import secrets
from dataclasses import dataclass
from hashlib import sha256
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import now
from app.models.ledger import (
    Allocation,
    BookingOperation,
    Branch,
    BusinessEvent,
    DatasetGeneration,
    OperationalEvent,
    ResourceRight,
    Terminal,
)
from app.schemas.business import Scope
from app.services.errors import BusinessError


@dataclass(frozen=True)
class Business:
    event: BusinessEvent
    generation: DatasetGeneration

    def scope(self) -> dict:
        return {
            "businessEventId": self.event.id,
            "allocationGeneration": self.generation.generation,
        }

    def check_scope(self, scope: Scope) -> None:
        if (
            scope.business_event_id != self.event.id
            or scope.allocation_generation != self.generation.generation
        ):
            raise BusinessError(
                409,
                "stale_generation",
                "Use the current business event and generation.",
            )


def current_business(session: Session, dataset_id: str) -> Business:
    row = session.execute(
        select(BusinessEvent, DatasetGeneration)
        .join(DatasetGeneration)
        .where(DatasetGeneration.dataset_id == dataset_id, DatasetGeneration.active)
    ).one_or_none()
    if row is None:
        raise BusinessError(404, "dataset_not_found", "Unknown dataset.")
    return Business(*row)


def identity(business: Business, terminal: Terminal) -> dict:
    return {
        "datasetId": business.generation.dataset_id,
        "branchId": terminal.branch_id,
        "terminalId": terminal.terminal_id,
        "provisioningId": terminal.provisioning_id,
    }


def audit(
    session: Session,
    business: Business,
    kind: str,
    terminal: Terminal | None = None,
    reference: str | None = None,
) -> None:
    session.add(
        OperationalEvent(
            business_id=business.event.id,
            provisioning_id=terminal.provisioning_id if terminal else None,
            kind=kind,
            reference=reference,
            recorded_at=now(),
        )
    )


def get_terminal(session: Session, business: Business, terminal_id: str) -> Terminal:
    terminal = session.scalar(
        select(Terminal).where(
            Terminal.business_id == business.event.id,
            Terminal.terminal_id == terminal_id,
        )
    )
    if terminal is None:
        raise BusinessError(404, "terminal_not_found", "Unknown terminal.")
    return terminal


def register(
    session: Session, business: Business, terminal_id: str, branch_id: str
) -> Terminal:
    if not session.get(Branch, (business.event.id, branch_id)):
        raise BusinessError(404, "branch_not_found", "Unknown branch.")
    if session.scalar(
        select(Terminal).where(
            Terminal.business_id == business.event.id,
            Terminal.terminal_id == terminal_id,
        )
    ):
        raise BusinessError(409, "terminal_exists", "Terminal already registered.")
    terminal = Terminal(
        provisioning_id=str(uuid4()),
        business_id=business.event.id,
        terminal_id=terminal_id,
        branch_id=branch_id,
        registered_at=now(),
    )
    session.add(terminal)
    session.flush()
    audit(session, business, "terminal_registered", terminal)
    return terminal


def grant_record(
    session: Session, business: Business, terminal: Terminal, grant: Allocation
) -> dict:
    rights = session.execute(
        select(ResourceRight.right_id, BookingOperation.event_id)
        .outerjoin(
            BookingOperation,
            (
                (BookingOperation.business_id == ResourceRight.business_id)
                & (BookingOperation.right_id == ResourceRight.right_id)
            ),
        )
        .where(ResourceRight.grant_id == grant.grant_id)
        .order_by(ResourceRight.ordinal)
    ).all()
    return {
        **business.scope(),
        "grantId": grant.grant_id,
        "identity": identity(business, terminal),
        "issuedAt": grant.issued_at,
        "rightIds": [right for right, _ in rights],
        "consumedRightIds": [right for right, op in rights if op is not None],
    }


def allocate(
    session: Session,
    business: Business,
    terminal: Terminal,
    count: int,
    key: str | None = None,
) -> tuple[dict, bool]:
    if terminal.recovery_requested_at:
        raise BusinessError(409, "recovery_required", "Terminal is on recovery hold.")
    if key is not None:
        previous = session.scalar(
            select(Allocation).where(Allocation.idempotency_key == key)
        )
        if previous:
            if previous.provisioning_id == terminal.provisioning_id:
                record = grant_record(session, business, terminal, previous)
                if len(record["rightIds"]) == count:
                    return record, False
            raise BusinessError(
                409, "idempotency_conflict", "Grant key belongs to a different request."
            )

    rights = session.scalars(
        select(ResourceRight)
        .where(
            ResourceRight.business_id == business.event.id,
            ResourceRight.grant_id.is_(None),
        )
        .order_by(ResourceRight.ordinal)
        .limit(count)
    ).all()
    if len(rights) != count:
        raise BusinessError(
            409,
            "insufficient_capacity",
            f"Only {len(rights)} rights are centrally available.",
        )
    return assign_rights(session, business, terminal, rights, key), True


def assign_rights(
    session: Session,
    business: Business,
    terminal: Terminal,
    rights: list[ResourceRight],
    key: str | None = None,
) -> dict:
    if not rights or any(
        right.grant_id or right.business_id != business.event.id for right in rights
    ):
        raise BusinessError(
            409, "invalid_allocation", "Only central rights can be assigned."
        )
    grant = Allocation(
        grant_id=str(uuid4()),
        business_id=business.event.id,
        provisioning_id=terminal.provisioning_id,
        idempotency_key=key,
        issued_at=now(),
    )
    session.add(grant)
    session.flush()
    for right in rights:
        right.grant_id = grant.grant_id
        right.provisioning_id = terminal.provisioning_id
    audit(session, business, "grant_issued", terminal, grant.grant_id)
    session.flush()
    return grant_record(session, business, terminal, grant)


def digest(token: str) -> str:
    return sha256(token.encode()).hexdigest()


def provision(session: Session, business: Business, terminal: Terminal) -> dict:
    if terminal.provisioned_at or terminal.recovery_requested_at:
        raise BusinessError(
            409,
            "recovery_required",
            "Enrollment already issued. Investigate missing local state.",
        )
    grants = session.scalars(
        select(Allocation)
        .where(Allocation.provisioning_id == terminal.provisioning_id)
        .order_by(Allocation.issued_at)
    ).all()
    if not grants:
        raise BusinessError(
            409, "no_allocation", "Issue a grant before provisioning this terminal."
        )
    credential = secrets.token_urlsafe(32)
    terminal.credential_digest = digest(credential)
    terminal.provisioned_at = now()
    audit(session, business, "terminal_provisioned", terminal)
    return {
        **business.scope(),
        "identity": identity(business, terminal),
        "credential": credential,
        "provisionedAt": terminal.provisioned_at,
        "bookingValueMinor": business.event.booking_value_minor,
        "grants": [
            grant_record(session, business, terminal, grant) for grant in grants
        ],
    }


def hold_for_recovery(session: Session, business: Business, terminal: Terminal) -> dict:
    if not terminal.provisioned_at:
        raise BusinessError(
            409, "not_provisioned", "This terminal has no enrollment to recover."
        )
    if not terminal.recovery_requested_at:
        terminal.recovery_requested_at = now()
        audit(session, business, "recovery_requested", terminal, "local_state_lost")
    return {
        "identity": identity(business, terminal),
        "recoveryRequestedAt": terminal.recovery_requested_at,
    }


def authenticate(session: Session, token: str) -> tuple[Terminal, Business]:
    row = session.execute(
        select(Terminal, BusinessEvent, DatasetGeneration)
        .join(BusinessEvent, Terminal.business_id == BusinessEvent.id)
        .join(DatasetGeneration)
        .where(Terminal.credential_digest == digest(token))
    ).one_or_none()
    if not row:
        raise BusinessError(403, "invalid_credential", "Terminal credential required.")
    terminal, event, generation = row
    if not generation.active:
        raise BusinessError(
            409, "stale_generation", "This enrollment belongs to a retired generation."
        )
    if terminal.recovery_requested_at:
        raise BusinessError(409, "recovery_required", "Terminal is on recovery hold.")
    return terminal, Business(event, generation)
