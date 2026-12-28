import secrets
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database.session import transaction
from app.models.ledger import Terminal
from app.services.registry import Business, authenticate


def write_session(request: Request) -> Iterator[Session]:
    with transaction(request.app.state.engine, write=True) as session:
        yield session


def read_session(request: Request) -> Iterator[Session]:
    with transaction(request.app.state.engine, write=False) as session:
        yield session


Write = Annotated[Session, Depends(write_session, scope="function")]
Read = Annotated[Session, Depends(read_session, scope="function")]
Bearer = Annotated[
    HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))
]


def token(credentials: Bearer) -> str:
    if not credentials:
        raise HTTPException(
            401,
            detail={"code": "missing_credential", "message": "Bearer token required."},
        )
    return credentials.credentials


def admin(request: Request, credentials: Bearer) -> None:
    expected = request.app.state.admin_token
    if not expected:
        raise HTTPException(
            503,
            detail={
                "code": "admin_disabled",
                "message": "Configure ISLAND_ADMIN_TOKEN.",
            },
        )
    if not secrets.compare_digest(token(credentials).encode(), expected.encode()):
        raise HTTPException(
            403, detail={"code": "admin_required", "message": "Admin access required."}
        )


def terminal(session: Write, credentials: Bearer) -> tuple[Terminal, Business]:
    return authenticate(session, token(credentials))


Enrollment = Annotated[tuple[Terminal, Business], Depends(terminal)]
