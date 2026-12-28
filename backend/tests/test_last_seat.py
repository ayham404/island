import sqlite3

from conftest import API, bearer, booking, dashboard, provision, recovery, scope, submit
from fastapi.testclient import TestClient

from app.main import create_app

PATH = f"{API}/datasets/last-seat"
INIT = f"{API}/demo/last-seat/initialize"


def activate(client, terminal):
    identity = terminal["identity"]
    return client.post(
        f"{API}/terminals/{identity['terminalId']}/activate",
        headers=bearer(terminal["credential"]),
        json={**scope(terminal), "identity": identity},
    )


def test_manifest_is_real_and_ownership_follows_generation(client, demos):
    demo = client.post(INIT).json()
    assert client.post(INIT).json() == demo
    for owner in ("A", "B"):
        snapshot = dashboard(client, PATH)
        assert snapshot["capacity"] == 32
        assert snapshot["confirmed"] == 31 and snapshot["allocated"] == 1
        assert all(t["freshness"] == "unknown" for t in snapshot["terminals"])
        assert [r["label"] for r in snapshot["inventory"]] == [
            f"{row}{column}" for row in range(1, 9) for column in "ABCD"
        ]
        remaining = [r for r in snapshot["inventory"] if not r["booked"]]
        assert remaining == [{"label": "6C", "rightId": "R23", "booked": False}]
        for name in ("A", "B"):
            terminal = provision(client, scope(demo), name, PATH)
            result = activate(client, terminal)
            assert result.status_code == 200
            assert result.headers["cache-control"] == "no-store"
            assert activate(client, terminal).status_code == 409
            profile = result.json()
            assert profile["flight"]["flightNumber"] == "IS-101"
            grant = profile["grants"][0]
            assert set(grant["rightIds"]) - set(grant["consumedRightIds"]) == (
                {"R23"} if name == owner else set()
            )
            op = booking(
                terminal, profile["lastSequence"] + 1, "R23", eventId=f"{owner}-{name}"
            )
            status = submit(client, terminal, [op]).json()["receipts"][0]
            assert status["status"] == ("accepted" if name == owner else "rejected")
        assert recovery(client, PATH)["confirmed"] == 32
        if owner == "A":
            demo = client.post(
                f"{API}/demo/last-seat/reset",
                json={
                    "confirm": "RESET_DEMO",
                    "expectedGeneration": 1,
                    "authorizedTerminal": "B",
                },
            ).json()
            assert demo["allocationGeneration"] == 2
            assert activate(client, terminal).status_code == 409
    assert dashboard(client)["confirmed"] == 0


def test_specific_requests_cannot_substitute_another_right(client, terminal_a):
    events = [
        booking(terminal_a, 1, "R01", requestedRightId="R02"),
        booking(terminal_a, 2, None, requestedRightId="missing"),
        booking(terminal_a, 3, None, requestedRightId="R07"),
        booking(terminal_a, 4, "R02", requestedRightId="R02"),
    ]
    receipts = submit(client, terminal_a, events).json()["receipts"]
    assert [r.get("reason") for r in receipts] == [
        "requested_right_mismatch",
        "unknown_requested_right",
        None,
        None,
    ]
    ledger = recovery(client)
    assert ledger["confirmed"] == ledger["waitlisted"] == 1
    assert ledger["timeline"][0]["event"]["requestedRightId"] == "R07"


def test_activation_rejects_spoofing_and_previously_used_enrollment(client, terminal_a):
    assert (
        client.post(
            f"{API}/terminals/B/activate",
            headers=bearer(terminal_a["credential"]),
            json={**scope(terminal_a), "identity": terminal_a["identity"]},
        ).status_code
        == 403
    )
    submit(client, terminal_a, [booking(terminal_a, 1, "R01")])
    assert activate(client, terminal_a).status_code == 409


def test_schema_migration_preserves_existing_operation_and_receipts(
    tmp_path, admin_token
):
    path = tmp_path / "migration.db"
    headers = bearer(admin_token)
    with TestClient(create_app(path, admin_token), headers=headers) as client:
        demo = client.post(f"{API}/demo/initialize").json()["datasets"][1]
        terminal = provision(client, scope(demo))
        event = booking(terminal, 1, "R01")
        submit(client, terminal, [event])
    with sqlite3.connect(path) as db:
        db.execute("ALTER TABLE terminals DROP COLUMN activated_at")
        db.execute("ALTER TABLE booking_operations DROP COLUMN requested_right_id")
        db.execute("PRAGMA user_version = 1")
    with TestClient(create_app(path, admin_token), headers=headers) as client:
        assert dashboard(client)["confirmed"] == 1
        assert (
            submit(client, terminal, [event]).json()["receipts"][0]["status"]
            == "duplicate"
        )
        assert activate(client, terminal).status_code == 409
        assert client.post(INIT).status_code == 200
