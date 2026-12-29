from fastapi import APIRouter, Response

from app.api.dependencies import Enrollment, Write
from app.schemas.business import (
    Activation,
    Batch,
    Heartbeat,
    Identifier,
    IncidentTiming,
)
from app.services.activation import activate
from app.services.errors import BusinessError
from app.services.ingestion import ingest
from app.services.presence import heartbeat, report_incident

router = APIRouter(tags=["Terminal"])


@router.post("/terminals/{terminal_id}/activate")
def activate_terminal(
    terminal_id: Identifier,
    body: Activation,
    enrollment: Enrollment,
    session: Write,
    response: Response,
) -> dict:
    terminal, business = enrollment
    if terminal_id != terminal.terminal_id:
        raise BusinessError(
            403, "identity_mismatch", "Terminal ID does not match the credential."
        )
    response.headers["Cache-Control"] = "no-store"
    return activate(session, business, terminal, body)


@router.post("/sync")
def sync(batch: Batch, enrollment: Enrollment, session: Write) -> dict:
    terminal, business = enrollment
    return ingest(session, business, terminal, batch)


@router.post("/terminals/{terminal_id}/heartbeat", status_code=204)
def record_contact(
    terminal_id: Identifier, body: Heartbeat, enrollment: Enrollment, session: Write
) -> None:
    terminal, _ = enrollment
    if terminal_id != terminal.terminal_id:
        raise BusinessError(
            403, "identity_mismatch", "Terminal ID does not match the credential."
        )
    heartbeat(session, terminal, body.pending)


@router.put("/terminals/{terminal_id}/incidents/{incident_id}", status_code=204)
def incident(
    terminal_id: Identifier,
    incident_id: Identifier,
    body: IncidentTiming,
    enrollment: Enrollment,
    session: Write,
) -> None:
    terminal, business = enrollment
    if terminal_id != terminal.terminal_id:
        raise BusinessError(
            403, "identity_mismatch", "Terminal ID does not match the credential."
        )
    report_incident(session, business, terminal, incident_id, body)
