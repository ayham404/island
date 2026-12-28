import secrets

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

API = "/api/v1"
DATASET = f"{API}/datasets/two-terminals"


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def admin_token():
    return secrets.token_urlsafe(32)


@pytest.fixture
def client(tmp_path, admin_token):
    app = create_app(tmp_path / "island.sqlite3", admin_token)
    with TestClient(app, headers=bearer(admin_token)) as test_client:
        yield test_client


@pytest.fixture
def demos(client):
    response = client.post(f"{API}/demo/initialize")
    assert response.status_code == 200
    return {row["datasetId"]: scope(row) for row in response.json()["datasets"]}


def scope(data):
    return {key: data[key] for key in ("businessEventId", "allocationGeneration")}


def provision(client, context, terminal="A", path=DATASET):
    response = client.post(f"{path}/terminals/{terminal}/provision", json=context)
    assert response.status_code == 201, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()


@pytest.fixture
def terminal_a(client, demos):
    return provision(client, demos["two-terminals"])


def booking(terminal, sequence, right_id, **changes):
    return {
        **scope(terminal),
        "eventId": f"{terminal['identity']['terminalId']}-{sequence}",
        "sequence": sequence,
        "occurredAt": "2026-12-28T10:05:00Z",
        "incidentId": "outage-1",
        "outcome": "confirmed" if right_id else "waitlisted",
        "rightId": right_id,
        "payloadVersion": 1,
        **changes,
    }


def submit(client, terminal, events):
    return client.post(
        f"{API}/sync",
        headers=bearer(terminal["credential"]),
        json={"identity": terminal["identity"], "events": events},
    )


def dashboard(client, path=DATASET):
    response = client.get(f"{path}/command-center")
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def recovery(client, path=DATASET):
    response = client.get(f"{path}/recovery")
    assert response.status_code == 200
    return response.json()
