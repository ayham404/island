from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response
from sqlalchemy.orm import Session

from app.api.dependencies import Read, Write, admin
from app.schemas.business import (
    CreateBusiness,
    DemoReset,
    GrantRequest,
    Identifier,
    RecoveryRequest,
    Registration,
    Scope,
)
from app.services.datasets import (
    create_business,
    initialize_demos,
    initialize_flight,
    reset_demo,
)
from app.services.registry import (
    allocate,
    current_business,
    get_terminal,
    hold_for_recovery,
    identity,
    provision,
    register,
)
from app.services.reports import report

router = APIRouter(dependencies=[Depends(admin)], tags=["Administration"])


@router.post("/demo/initialize")
def initialize(session: Write) -> dict:
    return {
        "datasets": [
            {"datasetId": business.generation.dataset_id, **business.scope()}
            for business in initialize_demos(session)
        ]
    }


@router.post("/demo/last-seat/initialize")
def initialize_last_seat(session: Write) -> dict:
    business = initialize_flight(session)
    return {"datasetId": business.generation.dataset_id, **business.scope()}


@router.post("/demo/{dataset_id}/reset")
def reset(dataset_id: Identifier, body: DemoReset, session: Write) -> dict:
    business = reset_demo(
        session, dataset_id, body.expected_generation, body.authorized_terminal
    )
    return {"datasetId": dataset_id, **business.scope()}


@router.post("/datasets/{dataset_id}/business-events", status_code=201)
def create(dataset_id: Identifier, body: CreateBusiness, session: Write) -> dict:
    business = create_business(session, dataset_id, body)
    return {"datasetId": dataset_id, **business.scope()}


@router.post("/datasets/{dataset_id}/terminals", status_code=201)
def register_terminal(
    dataset_id: Identifier, body: Registration, session: Write
) -> dict:
    business = current_business(session, dataset_id)
    business.check_scope(body)
    terminal = register(session, business, body.terminal_id, body.branch_id)
    return {
        **business.scope(),
        "identity": identity(business, terminal),
        "registeredAt": terminal.registered_at,
    }


def target(session: Session, dataset_id: str, terminal_id: str, body: Scope):
    business = current_business(session, dataset_id)
    business.check_scope(body)
    return business, get_terminal(session, business, terminal_id)


@router.post("/datasets/{dataset_id}/terminals/{terminal_id}/grants", status_code=201)
def issue_grant(
    dataset_id: Identifier,
    terminal_id: Identifier,
    body: GrantRequest,
    session: Write,
    response: Response,
    key: Annotated[Identifier, Header(alias="Idempotency-Key")],
) -> dict:
    business, terminal = target(session, dataset_id, terminal_id, body)
    grant, created = allocate(session, business, terminal, body.count, key)
    if not created:
        response.status_code = 200
    return grant


@router.post(
    "/datasets/{dataset_id}/terminals/{terminal_id}/provision", status_code=201
)
def provision_terminal(
    dataset_id: Identifier,
    terminal_id: Identifier,
    body: Scope,
    session: Write,
    response: Response,
) -> dict:
    business, terminal = target(session, dataset_id, terminal_id, body)
    response.headers["Cache-Control"] = "no-store"
    return provision(session, business, terminal)


@router.post("/datasets/{dataset_id}/terminals/{terminal_id}/recovery")
def request_recovery(
    dataset_id: Identifier,
    terminal_id: Identifier,
    body: RecoveryRequest,
    session: Write,
) -> dict:
    business, terminal = target(session, dataset_id, terminal_id, body)
    return hold_for_recovery(session, business, terminal)


@router.get("/datasets/{dataset_id}/command-center")
def command_center(dataset_id: Identifier, session: Read, response: Response) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return report(session, current_business(session, dataset_id), recovery=False)


@router.get("/datasets/{dataset_id}/recovery")
def recovery(dataset_id: Identifier, session: Read, response: Response) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return report(session, current_business(session, dataset_id), recovery=True)
