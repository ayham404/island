import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from app.api import admin, health, operator, terminal
from app.database.session import open_database
from app.services.errors import BusinessError


def create_app(
    database_path: Path | None = None, admin_token: str | None = None
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        default = Path(__file__).resolve().parents[1] / "island.sqlite3"
        path = database_path or Path(os.environ.get("ISLAND_DB_PATH", default))
        app.state.engine = open_database(path)
        app.state.operator_code = os.getenv("ISLAND_OPERATOR_CODE")
        app.state.operator_sessions = {}
        app.state.admin_token = (
            admin_token if admin_token is not None else os.getenv("ISLAND_ADMIN_TOKEN")
        )
        try:
            yield
        finally:
            app.state.engine.dispose()

    app = FastAPI(title="ISLAND", version="0.4.0", lifespan=lifespan)
    for module in (health, admin, terminal, operator):
        app.include_router(module.router, prefix="/api/v1")

    @app.exception_handler(BusinessError)
    async def business_error(request: Request, error: BusinessError):
        return JSONResponse(
            status_code=error.status,
            content={"detail": {"code": error.code, "message": error.message}},
        )

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, error: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content={
                "detail": {
                    "code": "invalid_request",
                    "message": "Invalid request fields.",
                }
            },
        )

    @app.exception_handler(OperationalError)
    async def unavailable(request: Request, error: OperationalError):
        return JSONResponse(
            status_code=503,
            headers={"Retry-After": "1"},
            content={
                "detail": {
                    "code": "database_unavailable",
                    "message": "Retry the same request.",
                }
            },
        )

    return app


app = create_app()
