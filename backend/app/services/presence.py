from sqlalchemy.orm import Session

from app.core.time import now
from app.models.ledger import Connectivity, Incident, Terminal
from app.schemas.business import IncidentTiming
from app.services.errors import BusinessError
from app.services.registry import Business, audit


def heartbeat(session: Session, terminal: Terminal, pending: int) -> None:
    session.add(
        Connectivity(
            provisioning_id=terminal.provisioning_id,
            kind="heartbeat",
            pending=pending,
            received_at=now(),
        )
    )


def report_incident(
    session: Session,
    business: Business,
    terminal: Terminal,
    incident_id: str,
    timing: IncidentTiming,
) -> None:
    if timing.recovered_at and timing.recovered_at < timing.started_at:
        raise BusinessError(
            422, "invalid_timing", "Recovery cannot precede the reported outage."
        )
    previous = session.get(Incident, (terminal.provisioning_id, incident_id))
    if previous is None:
        session.add(
            Incident(
                provisioning_id=terminal.provisioning_id,
                incident_id=incident_id,
                started_at=timing.started_at,
                recovered_at=timing.recovered_at,
                received_at=now(),
            )
        )
    else:
        if previous.started_at != timing.started_at or (
            previous.recovered_at is not None
            and previous.recovered_at != timing.recovered_at
        ):
            raise BusinessError(
                409,
                "incident_conflict",
                "Incident timing conflicts with the recorded report.",
            )
        if previous.recovered_at == timing.recovered_at:
            return
        previous.recovered_at = timing.recovered_at
        previous.received_at = now()
    audit(session, business, "incident_reported", terminal, incident_id)
