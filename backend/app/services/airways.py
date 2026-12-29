from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import now
from app.models.ledger import ResourceRight, Terminal
from app.schemas.business import Batch, CreateBusiness
from app.services.errors import BusinessError
from app.services.ingestion import ingest
from app.services.registry import Business, assign_rights, identity, register

DATASET = "last-seat"
FLIGHT = {
    "airline": "ISLAND Airways",
    "flightNumber": "IS-101",
    "departure": "AMM",
    "destination": "AQJ",
    "rows": 8,
    "columns": ["A", "B", "C", "D"],
}


def seat_label(ordinal: int) -> str:
    row, column = divmod(ordinal - 1, len(FLIGHT["columns"]))
    return f"{row + 1}{FLIGHT['columns'][column]}"


def seat_owner(session: Session, business_id: str) -> str:
    return session.execute(
        select(Terminal.terminal_id)
        .join(ResourceRight, ResourceRight.provisioning_id == Terminal.provisioning_id)
        .where(ResourceRight.business_id == business_id, ResourceRight.ordinal == 23)
    ).scalar_one()


def flight_config() -> CreateBusiness:
    return CreateBusiness.model_validate(
        {
            "capacity": FLIGHT["rows"] * len(FLIGHT["columns"]),
            "bookingValueMinor": 12500,
            "branches": [
                {"id": "amman", "name": "Amman"},
                {"id": "aqaba", "name": "Aqaba"},
            ],
        }
    )


def import_manifest(
    session: Session, business: Business, authorized_terminal: str
) -> None:
    rights = session.scalars(
        select(ResourceRight)
        .where(ResourceRight.business_id == business.event.id)
        .order_by(ResourceRight.ordinal)
    ).all()
    booked = [right for right in rights if seat_label(right.ordinal) != "6C"]
    last = next(right for right in rights if seat_label(right.ordinal) == "6C")
    # Import through the booking checks without claiming a device contact.
    for name, branch, assigned in (
        ("A", "amman", booked[:15]),
        ("B", "aqaba", booked[15:]),
    ):
        terminal = register(session, business, name, branch)
        assign_rights(
            session,
            business,
            terminal,
            assigned + ([last] if name == authorized_terminal else []),
        )
        batch = Batch.model_validate(
            {
                "identity": identity(business, terminal),
                "events": [
                    {
                        **business.scope(),
                        "eventId": str(uuid4()),
                        "sequence": seq,
                        "occurredAt": now(),
                        "incidentId": None,
                        "payloadVersion": 1,
                        "outcome": "confirmed",
                        "rightId": right.right_id,
                        "requestedRightId": right.right_id,
                    }
                    for seq, right in enumerate(assigned, 1)
                ],
            }
        )
        result = ingest(session, business, terminal, batch, imported=True)
        if any(receipt["status"] != "accepted" for receipt in result["receipts"]):
            raise BusinessError(
                409, "manifest_error", "Could not import the synthetic manifest."
            )
