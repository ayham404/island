from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from conftest import API, DATASET, bearer, booking, dashboard, provision, scope, submit

CUSTOM = f"{API}/datasets/example"


def create_custom(client, capacity=3):
    response = client.post(
        f"{CUSTOM}/business-events",
        json={
            "capacity": capacity,
            "branches": [{"id": "amman", "name": "Amman"}],
            "bookingValueMinor": 3050,
        },
    )
    assert response.status_code == 201
    return scope(response.json())


def register(client, context, terminal_id):
    return client.post(
        f"{CUSTOM}/terminals",
        json={
            **context,
            "branchId": "amman",
            "terminalId": terminal_id,
        },
    )


def grant(client, context, terminal, count, key):
    return client.post(
        f"{CUSTOM}/terminals/{terminal}/grants",
        json={**context, "count": count},
        headers={"Idempotency-Key": key},
    )


def test_demo_initialization_is_repeatable_and_uses_disjoint_grants(client, demos):
    assert client.post(f"{API}/demo/initialize").json()["datasets"] == [
        {"datasetId": name, **context} for name, context in demos.items()
    ]
    branches = dashboard(client, f"{API}/datasets/branches")
    assert branches["capacity"] == branches["allocated"] == 100
    assert {t["branchId"]: t["allocated"] for t in branches["terminals"]} == {
        "amman": 34,
        "irbid": 33,
        "aqaba": 33,
    }
    rights = []
    for name in ("amman", "irbid", "aqaba"):
        data = provision(client, demos["branches"], name, f"{API}/datasets/branches")
        rights.extend(data["grants"][0]["rightIds"])
    assert len(rights) == len(set(rights)) == 100
    small = dashboard(client)
    assert [row["allocated"] for row in small["terminals"]] == [6, 4]
    assert all(
        t["freshness"] == "unknown" and t["pending"] is None for t in small["terminals"]
    )


def test_register_grant_provision_and_retry(client):
    context = create_custom(client)
    response = register(client, context, "T")
    assert response.status_code == 201
    assert response.json()["identity"]["branchId"] == "amman"
    assert register(client, context, "T").status_code == 409
    assert (
        client.post(
            f"{CUSTOM}/terminals",
            json={
                **context,
                "branchId": "unknown",
                "terminalId": "X",
            },
        ).status_code
        == 404
    )
    assert (
        client.post(f"{CUSTOM}/terminals/T/provision", json=context).status_code == 409
    )
    first = grant(client, context, "T", 2, "first")
    assert first.status_code == 201
    assert first.json()["rightIds"] == ["R01", "R02"]
    retry = grant(client, context, "T", 2, "first")
    assert retry.status_code == 200 and retry.json() == first.json()
    assert (
        grant(client, context, "T", 1, "first").json()["detail"]["code"]
        == "idempotency_conflict"
    )
    assert grant(client, context, "T", 2, "new").status_code == 409
    assert dashboard(client, CUSTOM)["available"] == 1
    enrolled = provision(client, context, "T", CUSTOM)
    assert enrolled["grants"] == [first.json()]
    assert enrolled["bookingValueMinor"] == 3050
    assert submit(client, enrolled, [booking(enrolled, 1, "R01")]).status_code == 200
    replay = grant(client, context, "T", 2, "first").json()
    assert replay["consumedRightIds"] == ["R01"]
    assert grant(client, context, "T", 1, "new").json()["rightIds"] == ["R03"]
    assert grant(client, context, "T", 1, "extra").status_code == 409
    assert dashboard(client, CUSTOM)["allocated"] == 2


@pytest.mark.parametrize("value", [-1, 0, 1.5, True, "2", 100001])
def test_invalid_grant_counts(client, value):
    context = create_custom(client)
    register(client, context, "T")
    assert grant(client, context, "T", value, "new").status_code == 422
    assert dashboard(client, CUSTOM)["available"] == 3


def test_concurrent_grants_compete_for_last_right(client):
    context = create_custom(client, capacity=1)
    register(client, context, "T1")
    register(client, context, "T2")
    barrier = Barrier(2)

    def compete(name):
        barrier.wait(timeout=5)
        return grant(client, context, name, 1, name).status_code

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(compete, ["T1", "T2"])) == [201, 409]
    snapshot = dashboard(client, CUSTOM)
    assert snapshot["available"] == 0 and snapshot["allocated"] == 1


def test_provisioning_and_loss_do_not_restore_rights(client, terminal_a):
    event = booking(terminal_a, 1, "R01")
    submit(client, terminal_a, [event])
    endpoint = f"{DATASET}/terminals/A"
    context = scope(terminal_a)
    again = client.post(f"{endpoint}/provision", json=context)
    assert (
        again.status_code == 409
        and again.json()["detail"]["code"] == "recovery_required"
    )
    hold = {**context, "reason": "local_state_lost"}
    result = client.post(f"{endpoint}/recovery", json=hold)
    assert result.status_code == 200
    assert client.post(f"{endpoint}/recovery", json=hold).json() == result.json()
    assert submit(client, terminal_a, [event]).status_code == 409
    assert client.post(f"{endpoint}/provision", json=context).status_code == 409
    assert (
        client.post(
            f"{endpoint}/grants",
            json={**context, "count": 1},
            headers={"Idempotency-Key": "top-up"},
        ).status_code
        == 409
    )
    snapshot = dashboard(client)
    assert snapshot["available"] == 0 and snapshot["confirmed"] == 1
    assert snapshot["terminals"][0]["allocated"] == 5
    assert snapshot["terminals"][0]["recoveryRequestedAt"]


def test_admin_and_terminal_credentials_are_separate(client, terminal_a):
    auth = bearer(terminal_a["credential"])
    assert client.get(f"{DATASET}/command-center", headers=auth).status_code == 403
    assert client.post(f"{API}/demo/initialize", headers=auth).status_code == 403
    assert (
        client.get(
            f"{DATASET}/command-center", headers={"Authorization": ""}
        ).status_code
        == 401
    )
    assert (
        client.post(f"{API}/terminals/A/heartbeat", json={"pending": 0}).status_code
        == 403
    )
    assert (
        client.post(
            f"{API}/terminals/B/heartbeat", json={"pending": 0}, headers=auth
        ).status_code
        == 403
    )
    assert terminal_a["credential"] not in str(dashboard(client))


def test_reset_is_explicit_and_retires_only_one_demo(client, terminal_a):
    create_custom(client)
    custom = dashboard(client, CUSTOM)
    event = booking(terminal_a, 1, "R01")
    submit(client, terminal_a, [event])
    old = dashboard(client, f"{API}/datasets/branches")
    reset = f"{API}/demo/two-terminals/reset"
    body = {"confirm": "RESET_DEMO", "expectedGeneration": 1}
    assert client.post(reset, json={"expectedGeneration": 1}).status_code == 422
    assert client.post(f"{API}/demo/example/reset", json=body).status_code == 403
    assert dashboard(client)["confirmed"] == 1
    fresh = client.post(reset, json=body)
    assert fresh.status_code == 200 and fresh.json()["allocationGeneration"] == 2
    assert client.post(reset, json=body).status_code == 409
    assert submit(client, terminal_a, [event]).status_code == 409
    assert (
        client.post(
            f"{DATASET}/terminals/A/provision", json=scope(terminal_a)
        ).status_code
        == 409
    )
    updated = provision(client, scope(fresh.json()))
    assert (
        updated["identity"]["provisioningId"]
        != terminal_a["identity"]["provisioningId"]
    )
    assert (
        submit(client, updated, [event]).json()["receipts"][0]["reason"]
        == "operation_conflict"
    )
    stale = booking(updated, 1, "R01", eventId="older", **scope(terminal_a))
    assert (
        submit(client, updated, [stale]).json()["receipts"][0]["reason"]
        == "wrong_business_event"
    )
    assert dashboard(client)["confirmed"] == 0
    fresh_event = booking(updated, 1, "R01", eventId="fresh-1")
    assert (
        submit(client, updated, [fresh_event]).json()["receipts"][0]["status"]
        == "accepted"
    )
    assert dashboard(client)["confirmed"] == 1
    assert dashboard(client, CUSTOM)["businessEventId"] == custom["businessEventId"]
    assert (
        dashboard(client, f"{API}/datasets/branches")["businessEventId"]
        == old["businessEventId"]
    )
