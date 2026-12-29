import json
from hashlib import sha256
from typing import Any

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import now
from app.models.ledger import (
    BookingOperation,
    ConfirmedBooking,
    Connectivity,
    ResourceRight,
    SyncBatch,
    SyncReceipt,
    Terminal,
    WaitlistedRequest,
)
from app.schemas.business import Batch, BookingEvent, Identifier, Positive
from app.services.errors import BusinessError
from app.services.registry import Business, audit, identity

event_id_type = TypeAdapter(Identifier)
sequence_type = TypeAdapter(Positive)


def validate_operation(
    session: Session,
    business: Business,
    terminal: Terminal,
    event: BookingEvent,
    received_at: str,
) -> str | None:
    if event.allocation_generation != business.generation.generation:
        return "invalid_generation"
    if event.requested_right_id is not None:
        if not session.get(
            ResourceRight, (business.event.id, event.requested_right_id)
        ):
            return "unknown_requested_right"
        if event.outcome == "confirmed" and event.right_id != event.requested_right_id:
            return "requested_right_mismatch"
    if event.outcome == "waitlisted":
        if event.right_id is not None:
            return "waitlist_with_right"
        model = WaitlistedRequest
    else:
        if event.right_id is None:
            return "missing_right"
        right = session.get(ResourceRight, (business.event.id, event.right_id))
        if not right or right.provisioning_id != terminal.provisioning_id:
            return "right_not_owned"
        if session.scalar(
            select(BookingOperation.event_id).where(
                BookingOperation.business_id == business.event.id,
                BookingOperation.right_id == event.right_id,
            )
        ):
            return "right_consumed"
        model = ConfirmedBooking

    session.add(
        model(
            event_id=event.event_id,
            business_id=business.event.id,
            provisioning_id=terminal.provisioning_id,
            sequence=event.sequence,
            right_id=event.right_id,
            requested_right_id=event.requested_right_id,
            incident_id=event.incident_id,
            occurred_at=event.occurred_at,
            received_at=received_at,
            payload_version=event.payload_version,
        )
    )
    return None


def prior_decision(
    session: Session,
    event_id: str,
    fingerprint: str,
) -> tuple[str, str | None, str] | None:
    # The first delivery binds the ID, even if the operation arrives out of order.
    attempts = (
        select(SyncReceipt, SyncBatch.received_at)
        .join(SyncBatch)
        .where(SyncReceipt.event_id == event_id)
        .order_by(SyncReceipt.batch_id, SyncReceipt.position)
    )
    first = session.execute(attempts.limit(1)).one_or_none()
    if first is None:
        return None
    receipt, received_at = first
    if receipt.fingerprint != fingerprint:
        return "rejected", "operation_conflict", received_at
    if receipt.status == "retryable":
        # A conflicting delivery must never poison the original pending operation.
        decision = session.execute(
            attempts.where(
                SyncReceipt.fingerprint == fingerprint,
                SyncReceipt.status.in_(["accepted", "rejected"]),
            ).limit(1)
        ).one_or_none()
        if decision is None:
            return None
        receipt, received_at = decision
    if receipt.status == "accepted":
        return "duplicate", None, received_at
    return "rejected", receipt.reason, received_at


def decide(
    session: Session,
    business: Business,
    terminal: Terminal,
    payload: Any,
    received_at: str,
    event_id: str | None,
    fingerprint: str,
) -> tuple[str, str | None, str]:
    if not isinstance(payload, dict):
        return "rejected", "invalid_event_id", received_at
    if event_id is not None:
        previous = prior_decision(session, event_id, fingerprint)
        if previous:
            return previous
    # A queued operation from a retired event cannot reserve a slot in the new one.
    event_scope = payload.get("businessEventId")
    if isinstance(event_scope, str) and event_scope != business.event.id:
        return "rejected", "wrong_business_event", received_at
    try:
        sequence = sequence_type.validate_python(payload.get("sequence"))
    except ValidationError:
        return (
            "rejected",
            "invalid_event_id" if event_id is None else "invalid_sequence",
            received_at,
        )

    if sequence <= terminal.last_sequence:
        return "rejected", "sequence_conflict", received_at
    if sequence > terminal.last_sequence + 1:
        return "retryable", "sequence_gap", received_at

    # A permanent rejection occupies its slot so later valid requests can proceed.
    terminal.last_sequence = sequence
    if event_id is None:
        return "rejected", "invalid_event_id", received_at
    try:
        event = BookingEvent.model_validate(payload)
    except ValidationError:
        return "rejected", "invalid_event", received_at
    reason = validate_operation(session, business, terminal, event, received_at)
    return (
        ("rejected", reason, received_at) if reason else ("accepted", None, received_at)
    )


def ingest(
    session: Session,
    business: Business,
    terminal: Terminal,
    batch: Batch,
    *,
    imported: bool = False,
) -> dict:
    if batch.identity.model_dump() != identity(business, terminal):
        raise BusinessError(
            403,
            "identity_mismatch",
            "The batch must match the authenticated enrollment.",
        )

    received_at = now()
    record = SyncBatch(
        provisioning_id=terminal.provisioning_id, received_at=received_at
    )
    session.add(record)
    session.flush()
    receipts = []
    for position, payload in enumerate(batch.events):
        try:
            event_id = event_id_type.validate_python(
                payload.get("eventId") if isinstance(payload, dict) else None
            )
        except ValidationError:
            event_id = None
        canonical = json.dumps(
            [terminal.provisioning_id, payload], sort_keys=True, separators=(",", ":")
        )
        fingerprint = sha256(canonical.encode()).hexdigest()
        status, reason, decided_at = decide(
            session, business, terminal, payload, received_at, event_id, fingerprint
        )
        session.add(
            SyncReceipt(
                batch_id=record.id,
                position=position,
                event_id=event_id,
                fingerprint=fingerprint,
                status=status,
                reason=reason,
            )
        )
        # Later entries must see prior decisions and right consumption.
        session.flush()
        result = {"eventId": event_id, "status": status, "decidedAt": decided_at}
        if reason:
            result["reason"] = reason
        receipts.append(result)

    if not imported:
        session.add(
            Connectivity(
                provisioning_id=terminal.provisioning_id,
                kind="sync",
                received_at=received_at,
            )
        )
    audit(
        session,
        business,
        "manifest_imported" if imported else "sync_received",
        terminal,
        str(record.id),
    )
    return {"batchId": record.id, "receivedAt": received_at, "receipts": receipts}
