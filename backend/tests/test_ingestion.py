from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from conftest import (
    API,
    DATASET,
    bearer,
    booking,
    dashboard,
    provision,
    recovery,
    submit,
)


def test_two_terminals_replay_same_requests_without_double_counting(
    client, demos, terminal_a
):
    terminal_b = provision(client, demos["two-terminals"], "B")
    for terminal, count in ((terminal_a, 6), (terminal_b, 4)):
        rights = terminal["grants"][0]["rightIds"]
        assert len(rights) == count
        events = [booking(terminal, i, right) for i, right in enumerate(rights, 1)]
        events.extend(booking(terminal, i, None) for i in range(count + 1, 8))
        first = submit(client, terminal, events).json()
        assert [row["status"] for row in first["receipts"]] == ["accepted"] * 7
        for _ in range(2):
            replay = submit(client, terminal, events).json()
            assert [r["status"] for r in replay["receipts"]] == ["duplicate"] * 7
            assert [r["decidedAt"] for r in replay["receipts"]] == [
                first["receivedAt"]
            ] * 7

    report = recovery(client)
    assert report["accepted"] == report["requests"] == 14
    assert report["confirmed"] == 10 and report["waitlisted"] == 4
    assert report["duplicate"] == 28 and report["rejected"] == 0
    assert (
        report["processedValueMinor"] == 125000
        and report["waitlistedValueMinor"] == 50000
    )
    assert len(report["batches"]) == 6 and len(report["timeline"]) == 14
    confirmed = [
        row["event"]
        for row in report["timeline"]
        if row["event"]["outcome"] == "confirmed"
    ]
    assert len({op["rightId"] for op in confirmed}) == 10
    assert len({op["eventId"] for op in confirmed}) == 10

    snapshot = dashboard(client)
    assert snapshot["capacity"] == snapshot["confirmed"] == 10
    assert snapshot["available"] == snapshot["allocated"] == 0
    assert [(row["confirmed"], row["waitlisted"]) for row in snapshot["terminals"]] == [
        (6, 1),
        (4, 3),
    ]
    assert all(row["pending"] is None for row in snapshot["terminals"])
    assert len(snapshot["activity"]) == 14
    assert len(snapshot["syncActivity"]) == 6
    assert snapshot["audit"][0]["kind"] == "sync_received"


def test_mixed_batch_accepts_valid_neighbors_and_retains_rejections(client, terminal_a):
    events = [
        booking(terminal_a, 1, "R01"),
        booking(terminal_a, 2, "R07"),
        booking(terminal_a, 3, "R01"),
        booking(terminal_a, 4, "R02", allocationGeneration=2),
        booking(terminal_a, 5, "R02", payloadVersion=2),
        booking(terminal_a, 6, "R02", outcome="waitlisted"),
        booking(terminal_a, 7, None, outcome="confirmed"),
        booking(terminal_a, 8, "R02"),
        booking(terminal_a, 9, None),
    ]
    response = submit(client, terminal_a, events)
    assert response.status_code == 200
    receipts = response.json()["receipts"]
    assert [row.get("reason") for row in receipts] == [
        None,
        "right_not_owned",
        "right_consumed",
        "invalid_generation",
        "invalid_event",
        "waitlist_with_right",
        "missing_right",
        None,
        None,
    ]
    again = submit(client, terminal_a, events).json()["receipts"]
    assert [r["status"] for r in again] == [
        "duplicate",
        *(["rejected"] * 6),
        "duplicate",
        "duplicate",
    ]
    assert again[1:7] == receipts[1:7]
    report = recovery(client)
    assert report["confirmed"] == 2 and report["waitlisted"] == 1
    assert report["rejected"] == 12 and report["duplicate"] == 3
    assert dashboard(client)["allocated"] == 8


def test_idempotency_and_conflicting_payloads(client, terminal_a, demos):
    original = booking(terminal_a, 1, "R01")
    altered = {**original, "rightId": "R02"}
    payload = [original, dict(reversed(list(original.items()))), altered]
    result = submit(client, terminal_a, payload).json()["receipts"]
    assert [r["status"] for r in result] == ["accepted", "duplicate", "rejected"]
    assert result[2]["reason"] == "operation_conflict"
    other = provision(client, demos["two-terminals"], "B")
    collision = booking(other, 1, "R07", eventId=original["eventId"])
    assert (
        submit(client, other, [collision]).json()["receipts"][0]["reason"]
        == "operation_conflict"
    )
    assert dashboard(client)["confirmed"] == 1


def test_sequence_gap_is_retryable_and_cannot_be_poisoned_by_conflict(
    client, terminal_a
):
    late = booking(terminal_a, 2, "R02")
    earlier = booking(terminal_a, 1, "R01")
    batch = [late, {**late, "rightId": "R03"}, earlier, late, late]
    result = submit(client, terminal_a, batch).json()["receipts"]
    assert [r["status"] for r in result] == [
        "retryable",
        "rejected",
        "accepted",
        "accepted",
        "duplicate",
    ]
    assert result[0]["reason"] == "sequence_gap"
    assert result[1]["reason"] == "operation_conflict"
    assert (
        submit(client, terminal_a, [late]).json()["receipts"][0]["status"]
        == "duplicate"
    )
    wrong = {**earlier, "eventId": "new", "rightId": "R03"}
    assert (
        submit(client, terminal_a, [wrong]).json()["receipts"][0]["reason"]
        == "sequence_conflict"
    )
    assert dashboard(client)["confirmed"] == 2


def test_invalid_items_and_batch_limits(client, terminal_a):
    event = booking(terminal_a, 1, "R01")
    assert submit(client, terminal_a, []).status_code == 422
    assert submit(client, terminal_a, [event] * 101).status_code == 422
    result = submit(client, terminal_a, [None, {}, "invalid", event]).json()["receipts"]
    assert [row["status"] for row in result] == [
        "rejected",
        "rejected",
        "rejected",
        "accepted",
    ]
    assert result[0]["eventId"] is None
    assert dashboard(client)["confirmed"] == 1


@pytest.mark.parametrize(
    "changes",
    [
        {"occurredAt": "yesterday"},
        {"occurredAt": "2026-12-28T10:00:00"},
        {"occurredAt": "2026-02-30T10:00:00Z"},
        {"sequence": True},
        {"payloadVersion": True},
        {"outcome": "refund"},
        {"unitValue": 999999},
        {"businessEventId": "incorrect"},
        {"allocationGeneration": 0},
        {"rightId": "R99"},
    ],
)
def test_authoritative_payload_validation(client, terminal_a, changes):
    event = {**booking(terminal_a, 1, "R01"), **changes}
    assert (
        submit(client, terminal_a, [event]).json()["receipts"][0]["status"]
        == "rejected"
    )
    assert dashboard(client)["confirmed"] == 0


def test_invalid_id_does_not_block_next_sequenced_request(client, terminal_a):
    events = [booking(terminal_a, 1, "R01", eventId=""), booking(terminal_a, 2, "R02")]
    results = submit(client, terminal_a, events).json()["receipts"]
    assert results[0]["reason"] == "invalid_event_id"
    assert results[1]["status"] == "accepted"
    assert dashboard(client)["confirmed"] == 1


def test_dashboard_limits_recent_batches_without_truncating_recovery(
    client, terminal_a
):
    event = booking(terminal_a, 1, "R01")
    for _ in range(51):
        submit(client, terminal_a, [event])
    snapshot = dashboard(client)
    assert len(snapshot["syncActivity"]) == 50
    assert snapshot["syncActivity"][0]["batchId"] == 51
    assert snapshot["syncActivity"][-1]["batchId"] == 2
    assert recovery(client)["duplicate"] == 50


def test_identity_cannot_be_spoofed(client, terminal_a):
    headers = bearer(terminal_a["credential"])
    for field in terminal_a["identity"]:
        response = client.post(
            f"{API}/sync",
            headers=headers,
            json={
                "identity": {**terminal_a["identity"], field: "wrong"},
                "events": [booking(terminal_a, 1, "R01")],
            },
        )
        assert response.status_code == 403
    assert recovery(client)["batches"] == []


@pytest.mark.parametrize("same_operation", [True, False])
def test_concurrent_ingestion_consumes_one_right_once(
    client, terminal_a, same_operation
):
    barrier = Barrier(2)

    def send(index):
        event = booking(
            terminal_a, 1, "R01", eventId="same" if same_operation else f"op-{index}"
        )
        barrier.wait(timeout=5)
        return submit(client, terminal_a, [event]).json()["receipts"][0]["status"]

    with ThreadPoolExecutor(2) as pool:
        results = sorted(pool.map(send, range(2)))
    assert results == ["accepted", "duplicate" if same_operation else "rejected"]
    assert dashboard(client)["confirmed"] == 1
    assert dashboard(client)["allocated"] == 9


def test_incident_lifecycle_and_timeline_use_client_sequence(client, terminal_a):
    auth = bearer(terminal_a["credential"])
    path = f"{API}/terminals/A/incidents/outage-1"
    opened = {"startedAt": "2026-12-28T10:00:00Z", "recoveredAt": None}
    closed = {**opened, "recoveredAt": "2026-12-28T10:10:00Z"}
    assert client.put(path, json=opened, headers=auth).status_code == 204
    assert client.put(path, json=opened, headers=auth).status_code == 204
    events = [
        booking(terminal_a, 1, "R01"),
        booking(terminal_a, 2, None, occurredAt=opened["startedAt"]),
    ]
    submit(client, terminal_a, events)
    submit(client, terminal_a, events)
    assert client.put(path, json=closed, headers=auth).status_code == 204
    assert client.put(path, json=closed, headers=auth).status_code == 204
    assert client.put(path, json=opened, headers=auth).status_code == 409
    assert (
        client.put(
            path, json={**closed, "recoveredAt": "2025-01-01T00:00:00Z"}, headers=auth
        ).status_code
        == 422
    )
    incident = dashboard(client)["incidents"][0]
    assert incident["confirmed"] == incident["waitlisted"] == 1
    assert incident["processedValueMinor"] == 12500
    assert [entry["event"]["sequence"] for entry in incident["timeline"]] == [1, 2]
    assert (
        incident["timeline"][0]["receivedAt"]
        != incident["timeline"][0]["event"]["occurredAt"]
    )
    assert incident["recoveredAt"] == "2026-12-28T10:10:00.000000Z"


def test_heartbeat_freshness_does_not_infer_pending(monkeypatch, client, terminal_a):
    assert dashboard(client)["terminals"][0]["lastSeenAt"] is None
    auth = bearer(terminal_a["credential"])
    endpoint = f"{API}/terminals/A/heartbeat"
    assert client.post(endpoint, json={"pending": -1}, headers=auth).status_code == 422
    assert client.post(endpoint, json={"pending": 7}, headers=auth).status_code == 204
    current = dashboard(client)["terminals"][0]
    assert current["freshness"] == "current" and current["pending"] == 7
    assert current["lastSeenAt"]
    submit(client, terminal_a, [booking(terminal_a, 1, "R01")])
    assert dashboard(client)["terminals"][0]["pending"] is None
    monkeypatch.setattr(
        "app.services.reports.now", lambda: "2099-01-01T00:00:00.000000Z"
    )
    stale = dashboard(client)["terminals"][0]
    assert stale["freshness"] == "stale" and stale["pending"] is None
    assert stale["allocated"] == 5
    assert client.get(f"{DATASET}/recovery").status_code == 200
