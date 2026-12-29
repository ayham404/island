from collections import Counter, defaultdict
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.time import now
from app.models.ledger import (
    BookingOperation,
    Connectivity,
    Incident,
    OperationalEvent,
    ResourceRight,
    SyncBatch,
    SyncReceipt,
    Terminal,
)
from app.services.activation import inventory
from app.services.airways import DATASET
from app.services.registry import Business

FRESH_SECONDS = 30


def activity(business: Business, terminal: Terminal, op: BookingOperation) -> dict:
    return {
        "terminalId": terminal.terminal_id,
        "receivedAt": op.received_at,
        "event": {
            **business.scope(),
            "eventId": op.event_id,
            "sequence": op.sequence,
            "occurredAt": op.occurred_at,
            "incidentId": op.incident_id,
            "outcome": op.outcome,
            "rightId": op.right_id,
            "requestedRightId": op.requested_right_id,
            "payloadVersion": op.payload_version,
        },
    }


def totals(operations: list[BookingOperation], unit_value: int) -> dict:
    confirmed = sum(op.outcome == "confirmed" for op in operations)
    waitlisted = len(operations) - confirmed
    return {
        "requests": len(operations),
        "confirmed": confirmed,
        "waitlisted": waitlisted,
        "processedValueMinor": confirmed * unit_value,
        "waitlistedValueMinor": waitlisted * unit_value,
    }


def contact(session: Session, terminal: Terminal, as_of: str) -> dict:
    last = session.scalar(
        select(Connectivity)
        .where(Connectivity.provisioning_id == terminal.provisioning_id)
        .order_by(Connectivity.id.desc())
        .limit(1)
    )
    if not last:
        return {"lastSeenAt": None, "freshness": "unknown", "pending": None}
    age = datetime.fromisoformat(as_of) - datetime.fromisoformat(last.received_at)
    current = (
        0 <= age.total_seconds() <= FRESH_SECONDS and not terminal.recovery_requested_at
    )
    return {
        "lastSeenAt": last.received_at,
        "freshness": "current" if current else "stale",
        "pending": last.pending if current else None,
    }


def batch_reports(
    session: Session, business: Business, *, recent_only: bool
) -> list[dict]:
    query = (
        select(SyncBatch, Terminal.terminal_id, SyncReceipt)
        .join(Terminal, SyncBatch.provisioning_id == Terminal.provisioning_id)
        .join(SyncReceipt)
        .where(Terminal.business_id == business.event.id)
        .order_by(SyncBatch.id.desc(), SyncReceipt.position)
    )
    if recent_only:
        recent = (
            select(SyncBatch.id)
            .join(Terminal)
            .where(Terminal.business_id == business.event.id)
            .order_by(SyncBatch.id.desc())
            .limit(50)
        )
        query = query.where(SyncBatch.id.in_(recent))
    batches = {}
    for batch, terminal_id, receipt in session.execute(query):
        if batch.id not in batches:
            batches[batch.id] = {
                "batchId": batch.id,
                "terminalId": terminal_id,
                "receivedAt": batch.received_at,
                "accepted": 0,
                "duplicate": 0,
                "rejected": 0,
                "retryable": 0,
                "receipts": [],
            }
        report = batches[batch.id]
        report[receipt.status] += 1
        report["receipts"].append(
            {
                "eventId": receipt.event_id,
                "status": receipt.status,
                "reason": receipt.reason,
            }
        )
    return list(batches.values())


def incident_reports(
    session: Session,
    business: Business,
    terminals: dict[str, Terminal],
    operations: list[BookingOperation],
) -> list[dict]:
    grouped = defaultdict(list)
    for op in operations:
        if op.incident_id:
            grouped[op.provisioning_id, op.incident_id].append(op)
    incidents = session.scalars(
        select(Incident)
        .join(Terminal)
        .where(Terminal.business_id == business.event.id)
        .order_by(Incident.received_at.desc(), Incident.incident_id)
    )
    reports = []
    for incident in incidents:
        terminal = terminals[incident.provisioning_id]
        events = grouped[incident.provisioning_id, incident.incident_id]
        reports.append(
            {
                "terminalId": terminal.terminal_id,
                "incidentId": incident.incident_id,
                "startedAt": incident.started_at,
                "recoveredAt": incident.recovered_at,
                "reportedAt": incident.received_at,
                **totals(events, business.event.booking_value_minor),
                "timeline": [activity(business, terminal, op) for op in events],
            }
        )
    return reports


def report(session: Session, business: Business, *, recovery: bool) -> dict:
    event = business.event
    as_of = now()
    terminals = {
        terminal.provisioning_id: terminal
        for terminal in session.scalars(
            select(Terminal)
            .where(Terminal.business_id == event.id)
            .order_by(Terminal.terminal_id)
        )
    }
    operations = session.scalars(
        select(BookingOperation)
        .where(BookingOperation.business_id == event.id)
        .order_by(BookingOperation.provisioning_id, BookingOperation.sequence)
    ).all()
    batches = batch_reports(session, business, recent_only=not recovery)
    summary = {
        **business.scope(),
        "datasetId": business.generation.dataset_id,
        "asOf": as_of,
        "bookingValueMinor": event.booking_value_minor,
        **totals(operations, event.booking_value_minor),
        "incidents": incident_reports(session, business, terminals, operations),
    }
    if business.generation.dataset_id == DATASET:
        summary.update(inventory(session, business))
    rights = dict(
        session.execute(
            select(ResourceRight.provisioning_id, func.count())
            .where(ResourceRight.business_id == event.id)
            .group_by(ResourceRight.provisioning_id)
        ).all()
    )
    counts = Counter((op.provisioning_id, op.outcome) for op in operations)
    last_sync = dict(
        session.execute(
            select(Connectivity.provisioning_id, func.max(Connectivity.received_at))
            .join(Terminal)
            .where(Terminal.business_id == event.id, Connectivity.kind == "sync")
            .group_by(Connectivity.provisioning_id)
        ).all()
    )
    reports = []
    for owner, terminal in terminals.items():
        confirmed = counts[owner, "confirmed"]
        reports.append(
            {
                "terminalId": terminal.terminal_id,
                "branchId": terminal.branch_id,
                "registeredAt": terminal.registered_at,
                "provisionedAt": terminal.provisioned_at,
                "activatedAt": terminal.activated_at,
                "lastSynchronizedAt": last_sync.get(owner),
                "recoveryRequestedAt": terminal.recovery_requested_at,
                "allocated": rights.get(owner, 0) - confirmed,
                "confirmed": confirmed,
                "waitlisted": counts[owner, "waitlisted"],
                **contact(session, terminal, as_of),
            }
        )
    if recovery:
        return {
            **summary,
            "terminals": reports,
            "batches": batches,
            **{
                key: sum(batch[key] for batch in batches)
                for key in ("accepted", "duplicate", "rejected", "retryable")
            },
            "timeline": [
                activity(business, terminals[op.provisioning_id], op)
                for op in operations
            ],
        }
    audit = session.scalars(
        select(OperationalEvent)
        .where(OperationalEvent.business_id == event.id)
        .order_by(OperationalEvent.id.desc())
        .limit(50)
    )
    recent = sorted(
        operations, key=lambda op: (op.received_at, op.event_id), reverse=True
    )[:50]
    return {
        **summary,
        "serverStatus": "ok",
        "capacity": event.capacity,
        "available": rights.get(None, 0),
        "allocated": sum(row["allocated"] for row in reports),
        "terminals": reports,
        "activity": [
            activity(business, terminals[op.provisioning_id], op) for op in recent
        ],
        "syncActivity": [
            {k: v for k, v in batch.items() if k != "receipts"} for batch in batches
        ],
        "audit": [
            {
                "kind": row.kind,
                "recordedAt": row.recorded_at,
                "reference": row.reference,
                "terminalId": terminals[row.provisioning_id].terminal_id
                if row.provisioning_id
                else None,
            }
            for row in audit
        ],
    }
