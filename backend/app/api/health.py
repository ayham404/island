from fastapi import APIRouter, Response

from app.schemas.health import Health

router = APIRouter()


@router.get("/health")
def health(response: Response) -> Health:
    response.headers["Cache-Control"] = "no-store"
    return Health()
