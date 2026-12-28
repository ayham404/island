from fastapi.testclient import TestClient

from app.main import create_app


def test_health_is_live_and_uncacheable(tmp_path):
    app = create_app(tmp_path / "health.sqlite3")
    with TestClient(app) as client:
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"
