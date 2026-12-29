import sqlite3

import pytest
from conftest import (
    API,
    DATASET,
    bearer,
    booking,
    dashboard,
    provision,
    recovery,
    scope,
    submit,
)
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.exc import IntegrityError, OperationalError

from app.database.session import transaction
from app.main import create_app
from app.models.ledger import (
    BookingOperation,
    ResourceRight,
    Terminal,
    WaitlistedRequest,
)


def test_persistent_receipts_and_rights_after_restart(tmp_path, admin_token):
    path = tmp_path / "restart.sqlite3"
    headers = bearer(admin_token)
    with TestClient(create_app(path, admin_token), headers=headers) as client:
        demo = client.post(f"{API}/demo/initialize").json()["datasets"][1]
        terminal = provision(client, scope(demo))
        events = [booking(terminal, 1, "R01"), booking(terminal, 2, None)]
        # Simulate a lost response after commit.
        submit(client, terminal, events)
    assert path.is_file()
    with TestClient(create_app(path, admin_token), headers=headers) as restarted:
        assert restarted.post(f"{API}/demo/initialize").json()["datasets"][1] == demo
        result = submit(restarted, terminal, events).json()["receipts"]
        assert [row["status"] for row in result] == ["duplicate", "duplicate"]
        assert (
            dashboard(restarted)["confirmed"] == dashboard(restarted)["waitlisted"] == 1
        )
        assert (
            restarted.post(
                f"{DATASET}/terminals/A/provision", json=scope(demo)
            ).status_code
            == 409
        )
        assert (
            submit(restarted, terminal, [booking(terminal, 3, "R01")]).json()[
                "receipts"
            ][0]["reason"]
            == "right_consumed"
        )
        assert recovery(restarted)["requests"] == 2


def test_interrupted_batch_rolls_back_entire_transaction_and_can_retry(
    client, terminal_a
):
    engine = client.app.state.engine
    events = [booking(terminal_a, 1, "R01"), booking(terminal_a, 2, "R02")]
    calls = 0

    def fail_second_insert(
        connection, cursor, statement, parameters, context, executemany
    ):
        nonlocal calls
        if statement.startswith("INSERT INTO booking_operations"):
            calls += 1
            if calls == 2:
                raise OperationalError(
                    statement, parameters, sqlite3.OperationalError("interrupted")
                )

    event.listen(engine, "before_cursor_execute", fail_second_insert)
    try:
        response = submit(client, terminal_a, events)
    finally:
        event.remove(engine, "before_cursor_execute", fail_second_insert)
    assert response.status_code == 503 and response.headers["retry-after"] == "1"
    assert dashboard(client)["confirmed"] == 0
    assert recovery(client)["batches"] == []
    assert [
        row["status"] for row in submit(client, terminal_a, events).json()["receipts"]
    ] == [
        "accepted",
        "accepted",
    ]


def test_foreign_keys_and_schema_version(client, demos):
    engine = client.app.state.engine
    with engine.connect() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_keys").scalar_one() == 1
        assert conn.exec_driver_sql("PRAGMA user_version").scalar_one() == 2
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        assert conn.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"


def test_database_enforces_capacity_owner_and_consumption(client, terminal_a):
    event_id = terminal_a["businessEventId"]
    owner = terminal_a["identity"]["provisioningId"]
    engine = client.app.state.engine
    submit(client, terminal_a, [booking(terminal_a, 1, "R01")])
    with transaction(engine, write=False) as session:
        other = session.scalar(
            select(Terminal).where(
                Terminal.business_id == event_id, Terminal.terminal_id == "B"
            )
        )
        assert other is not None
        other_id = other.provisioning_id

    for fields in [
        {"event_id": "wrong-owner", "right_id": "R07"},
        {"event_id": "spent", "right_id": "R01"},
        {"event_id": "missing", "right_id": "R99"},
        {"event_id": "invalid", "outcome": "waitlisted", "right_id": "R02"},
    ]:
        with pytest.raises(IntegrityError), transaction(engine, write=True) as session:
            session.execute(
                BookingOperation.__table__.insert().values(
                    {
                        "business_id": event_id,
                        "provisioning_id": owner,
                        "sequence": 2,
                        "outcome": "confirmed",
                        "occurred_at": "now",
                        "received_at": "now",
                        "payload_version": 1,
                        **fields,
                    }
                )
            )
    with pytest.raises(IntegrityError), transaction(engine, write=True) as session:
        session.add(
            ResourceRight(business_id=event_id, right_id="R11", capacity=10, ordinal=11)
        )
    with pytest.raises(IntegrityError), transaction(engine, write=True) as session:
        session.get(ResourceRight, (event_id, "R02")).provisioning_id = other_id
    with transaction(engine, write=False) as session:
        assert session.scalars(select(WaitlistedRequest)).all() == []
    assert dashboard(client)["confirmed"] == 1


def test_unsupported_schema_fails_without_reinitializing(tmp_path):
    path = tmp_path / "old.db"
    with sqlite3.connect(path) as conn:
        conn.execute("PRAGMA user_version = 999")
    with (
        pytest.raises(RuntimeError, match="Unsupported ISLAND schema"),
        TestClient(create_app(path)),
    ):
        pass
    with sqlite3.connect(path) as conn:
        assert conn.execute("PRAGMA user_version").fetchone() == (999,)


def test_foreign_unversioned_database_is_left_intact(tmp_path):
    path = tmp_path / "other.sqlite3"
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE unrelated (id INTEGER PRIMARY KEY)")
    with (
        pytest.raises(RuntimeError, match="nonempty unversioned"),
        TestClient(create_app(path)),
    ):
        pass
    with sqlite3.connect(path) as conn:
        assert conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        ).fetchall() == [("unrelated",)]


def test_unconfigured_admin_cannot_initialize(tmp_path, monkeypatch):
    monkeypatch.delenv("ISLAND_ADMIN_TOKEN", raising=False)
    with TestClient(create_app(tmp_path / "disabled.sqlite3")) as client:
        assert client.post(f"{API}/demo/initialize").status_code == 503
        assert client.get(f"{API}/health").status_code == 200
