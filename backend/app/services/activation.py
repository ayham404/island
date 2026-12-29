from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import now
from app.models.ledger import Allocation, BookingOperation, ResourceRight, Terminal
from app.schemas.business import Activation
from app.services.airways import DATASET, FLIGHT, seat_label
from app.services.errors import BusinessError
from app.services.registry import Business, audit, grant_record, identity


def inventory(session: Session, business: Business) -> dict:
    flight = business.generation.dataset_id == DATASET
    rows = session.execute(
        select(ResourceRight, BookingOperation.event_id)
        .outerjoin(
            BookingOperation,
            (BookingOperation.business_id == ResourceRight.business_id)
            & (BookingOperation.right_id == ResourceRight.right_id),
        )
        .where(ResourceRight.business_id == business.event.id)
        .order_by(ResourceRight.ordinal)
    )
    return {
        "flight": FLIGHT if flight else None,
        "inventory": [
            {
                "rightId": right.right_id,
                "label": seat_label(right.ordinal) if flight else right.right_id,
                "booked": op is not None,
            }
            for right, op in rows
        ],
    }


def activate(
    session: Session, business: Business, terminal: Terminal, request: Activation
) -> dict:
    business.check_scope(request)
    if request.identity.model_dump() != identity(business, terminal):
        raise BusinessError(
            403, "identity_mismatch", "The enrollment does not match the credential."
        )
    if terminal.activated_at:
        raise BusinessError(
            409, "recovery_required", "This enrollment was already activated."
        )
    grants = session.scalars(
        select(Allocation)
        .where(Allocation.provisioning_id == terminal.provisioning_id)
        .order_by(Allocation.issued_at)
    ).all()
    records = [grant_record(session, business, terminal, grant) for grant in grants]
    # Only a manifest import can precede activation.
    imported = business.generation.dataset_id == DATASET
    baseline = sum(len(grant["consumedRightIds"]) for grant in records)
    if terminal.last_sequence != (baseline if imported else 0):
        raise BusinessError(
            409, "recovery_required", "This terminal already has operational history."
        )
    terminal.activated_at = now()
    audit(session, business, "terminal_activated", terminal)
    return {
        **business.scope(),
        **inventory(session, business),
        "identity": identity(business, terminal),
        "bookingValueMinor": business.event.booking_value_minor,
        "provisionedAt": terminal.provisioned_at,
        "activatedAt": terminal.activated_at,
        "lastSequence": terminal.last_sequence,
        "grants": records,
    }
