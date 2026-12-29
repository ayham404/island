import secrets

from fastapi.testclient import TestClient

from app.main import create_app

OP = "/api/v1/operator"
FLIGHT = f"{OP}/datasets/last-seat"


def test_operator_is_scoped_to_reports_and_demo_controls(
    tmp_path, monkeypatch, admin_token
):
    code = secrets.token_urlsafe(32)
    monkeypatch.setenv("ISLAND_OPERATOR_CODE", code)
    with TestClient(create_app(tmp_path / "db", admin_token)) as browser:
        assert browser.get(f"{FLIGHT}/recovery").status_code == 401
        assert (
            browser.post(f"{OP}/session", json={"code": admin_token}).status_code == 403
        )
        login = browser.post(f"{OP}/session", json={"code": code})
        assert login.status_code == 204
        assert "HttpOnly" in login.headers["set-cookie"]
        assert "SameSite=strict" in login.headers["set-cookie"]
        assert browser.post("/api/v1/demo/initialize").status_code == 401
        initial = browser.post(f"{OP}/last-seat/initialize").json()
        assert initial["authorizedTerminal"] == "A"
        assert browser.get(f"{FLIGHT}/command-center").json()["confirmed"] == 31
        assert (
            browser.get(f"{FLIGHT}/recovery").json()["terminals"][0][
                "lastSynchronizedAt"
            ]
            is None
        )
        reset = f"{OP}/last-seat/reset"
        body = {
            "expectedGeneration": initial["allocationGeneration"],
            "authorizedTerminal": "B",
        }
        assert browser.post(reset, json=body).status_code == 422
        body["confirm"] = "RESET_DEMO"
        result = browser.post(reset, json=body).json()
        assert result["authorizedTerminal"] == "B"
        assert result["allocationGeneration"] == initial["allocationGeneration"] + 1
        assert browser.post(reset, json=body).status_code == 409
        assert browser.delete(f"{OP}/session").status_code == 204
        assert browser.get(f"{FLIGHT}/command-center").status_code == 401


def test_operator_disabled_for_shared_secret(client, admin_token):
    client.app.state.operator_code = admin_token
    assert client.post(f"{OP}/session", json={"code": admin_token}).status_code == 503
