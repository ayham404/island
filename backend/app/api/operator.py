"""Local operator sessions. The browser never receives the administrator token."""

import secrets
from time import monotonic
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from pydantic import Field

from app.api.dependencies import Read, Write
from app.schemas.business import DemoReset, Identifier, Payload
from app.services.airways import DATASET, seat_owner
from app.services.datasets import initialize_flight, reset_demo
from app.services.errors import BusinessError
from app.services.registry import current_business
from app.services.reports import report

router = APIRouter(prefix="/operator", tags=["Operator"])
COOKIE = "island_operator"
PATH = "/api/v1/operator"
LIFETIME = 8 * 60 * 60


class SignIn(Payload):
    code: Annotated[str, Field(min_length=1, max_length=256)]


def require_operator(request: Request, response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    session = request.cookies.get(COOKIE)
    if request.app.state.operator_sessions.get(session, 0) <= monotonic():
        raise BusinessError(401, "operator_required", "Sign in as an operator.")


@router.post("/session", status_code=204)
def sign_in(body: SignIn, request: Request, response: Response) -> None:
    code = request.app.state.operator_code
    if not code or code == request.app.state.admin_token:
        raise BusinessError(
            503, "operator_disabled", "Configure a separate operator code."
        )
    if not secrets.compare_digest(body.code.encode(), code.encode()):
        raise BusinessError(403, "operator_denied", "Invalid operator code.")
    sessions = request.app.state.operator_sessions
    now = monotonic()
    for expired in [key for key, expiry in sessions.items() if expiry <= now]:
        sessions.pop(expired, None)
    sessions.pop(request.cookies.get(COOKIE), None)
    key = secrets.token_urlsafe(32)
    sessions[key] = now + LIFETIME
    response.set_cookie(
        COOKIE,
        key,
        httponly=True,
        samesite="strict",
        path=PATH,
        secure=request.url.scheme == "https",
    )
    response.headers["Cache-Control"] = "no-store"


@router.delete("/session", status_code=204)
def sign_out(request: Request, response: Response) -> None:
    request.app.state.operator_sessions.pop(request.cookies.get(COOKIE), None)
    response.delete_cookie(COOKIE, path=PATH)
    response.headers["Cache-Control"] = "no-store"


protected = [Depends(require_operator)]


@router.get("/datasets/{dataset_id}/command-center", dependencies=protected)
def command_center(dataset_id: Identifier, session: Read) -> dict:
    return report(session, current_business(session, dataset_id), recovery=False)


@router.get("/datasets/{dataset_id}/recovery", dependencies=protected)
def recovery(dataset_id: Identifier, session: Read) -> dict:
    return report(session, current_business(session, dataset_id), recovery=True)


@router.post("/last-seat/initialize", dependencies=protected)
def initialize(session: Write) -> dict:
    business = initialize_flight(session)
    return {
        "datasetId": DATASET,
        **business.scope(),
        "authorizedTerminal": seat_owner(session, business.event.id),
    }


@router.post("/last-seat/reset", dependencies=protected)
def reset(body: DemoReset, session: Write) -> dict:
    business = reset_demo(
        session, DATASET, body.expected_generation, body.authorized_terminal
    )
    return {
        "datasetId": DATASET,
        **business.scope(),
        "authorizedTerminal": seat_owner(session, business.event.id),
    }
