from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import now
from app.models.ledger import Branch, BusinessEvent, DatasetGeneration, ResourceRight
from app.schemas.business import CreateBusiness
from app.services.airways import DATASET, flight_config, import_manifest
from app.services.errors import BusinessError
from app.services.registry import Business, allocate, audit, current_business, register

DEMO_PLANS = {
    "branches": [
        ("amman", "Amman", "amman", 34),
        ("irbid", "Irbid", "irbid", 33),
        ("aqaba", "Aqaba", "aqaba", 33),
    ],
    "two-terminals": [("amman", "Amman", "A", 6), ("irbid", "Irbid", "B", 4)],
}


def create_business(
    session: Session,
    dataset_id: str,
    config: CreateBusiness,
    *,
    generation: int = 1,
    demo: bool = False,
) -> Business:
    if not demo and (dataset_id in DEMO_PLANS or dataset_id == DATASET):
        raise BusinessError(
            409, "reserved_dataset", "Use demo initialization for this dataset."
        )
    if session.scalar(
        select(DatasetGeneration).where(
            DatasetGeneration.dataset_id == dataset_id, DatasetGeneration.active
        )
    ):
        raise BusinessError(409, "dataset_exists", "Dataset already exists.")
    dataset = DatasetGeneration(
        dataset_id=dataset_id,
        generation=generation,
        is_demo=demo,
        active=True,
        created_at=now(),
    )
    session.add(dataset)
    session.flush()
    event = BusinessEvent(
        id=str(uuid4()),
        generation_id=dataset.id,
        capacity=config.capacity,
        booking_value_minor=config.booking_value_minor,
    )
    session.add(event)
    session.flush()
    session.add_all(
        Branch(business_id=event.id, branch_id=b.id, name=b.name)
        for b in config.branches
    )
    width = max(2, len(str(event.capacity)))
    session.add_all(
        ResourceRight(
            business_id=event.id,
            right_id=f"R{ordinal:0{width}}",
            ordinal=ordinal,
            capacity=event.capacity,
        )
        for ordinal in range(1, event.capacity + 1)
    )
    business = Business(event, dataset)
    audit(session, business, "business_created")
    session.flush()
    return business


def seed_demo(session: Session, dataset_id: str, generation: int) -> Business:
    plan = DEMO_PLANS[dataset_id]
    config = CreateBusiness.model_validate(
        {
            "capacity": sum(count for _, _, _, count in plan),
            "bookingValueMinor": 12500,
            "branches": [{"id": branch, "name": name} for branch, name, _, _ in plan],
        }
    )
    business = create_business(
        session, dataset_id, config, generation=generation, demo=True
    )
    for branch, _, terminal_id, count in plan:
        terminal = register(session, business, terminal_id, branch)
        allocate(session, business, terminal, count)
    return business


def initialize_demos(session: Session) -> list[Business]:
    businesses = []
    for dataset_id in DEMO_PLANS:
        existing = session.scalar(
            select(DatasetGeneration).where(
                DatasetGeneration.dataset_id == dataset_id, DatasetGeneration.active
            )
        )
        businesses.append(
            current_business(session, dataset_id)
            if existing
            else seed_demo(session, dataset_id, 1)
        )
    return businesses


def seed_flight(session: Session, generation: int, owner: str = "A") -> Business:
    business = create_business(
        session, DATASET, flight_config(), generation=generation, demo=True
    )
    import_manifest(session, business, owner)
    return business


def initialize_flight(session: Session) -> Business:
    if session.scalar(
        select(DatasetGeneration).where(
            DatasetGeneration.dataset_id == DATASET, DatasetGeneration.active
        )
    ):
        return current_business(session, DATASET)
    return seed_flight(session, 1)


def reset_demo(
    session: Session,
    dataset_id: str,
    expected_generation: int,
    authorized_terminal: str | None = None,
) -> Business:
    business = current_business(session, dataset_id)
    dataset = business.generation
    if not dataset.is_demo or (dataset_id not in DEMO_PLANS and dataset_id != DATASET):
        raise BusinessError(403, "not_a_demo", "Only seeded demos can be reset.")
    if authorized_terminal and dataset_id != DATASET:
        raise BusinessError(
            422, "invalid_owner", "Seat ownership applies only to the Last Seat demo."
        )
    if dataset.generation != expected_generation:
        raise BusinessError(409, "stale_generation", "The demo has already changed.")
    dataset.active = False
    audit(session, business, "demo_retired")
    session.flush()
    if dataset_id == DATASET:
        return seed_flight(session, expected_generation + 1, authorized_terminal or "A")
    return seed_demo(session, dataset_id, expected_generation + 1)
