"""Issue one enrollment file per demo terminal, using the local admin API."""

import argparse
import json
import os
import tempfile
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener

from app.services.datasets import DEMO_PLANS


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", choices=[*DEMO_PLANS, "last-seat"])
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument(
        "--reset", action="store_true", help="Retire this demo generation"
    )
    parser.add_argument(
        "--owner", choices=["A", "B"], help="6C owner on Last Seat reset"
    )
    args = parser.parse_args()
    if args.owner and (not args.reset or args.dataset != "last-seat"):
        parser.error("--owner requires last-seat --reset")
    token = os.getenv("ISLAND_ADMIN_TOKEN")
    if not token:
        parser.error("Set ISLAND_ADMIN_TOKEN in this backend shell.")
    client = build_opener(ProxyHandler({}))

    def post(path: str, body: dict) -> dict:
        request = Request(
            f"http://127.0.0.1:{args.port}/api/v1/{path}",
            data=json.dumps(body).encode(),
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
        )
        with client.open(request, timeout=10) as response:
            return json.load(response)

    try:
        demos = post("demo/initialize", {})["datasets"]
        flight = post("demo/last-seat/initialize", {})
        dataset = args.dataset
        current = next(row for row in [*demos, flight] if row["datasetId"] == dataset)
        if args.reset:
            body = {
                "confirm": "RESET_DEMO",
                "expectedGeneration": current["allocationGeneration"],
            }
            if args.owner:
                body["authorizedTerminal"] = args.owner
            current = post(f"demo/{dataset}/reset", body)
        scope = {
            key: current[key] for key in ("businessEventId", "allocationGeneration")
        }
        terminals = (
            ["A", "B"]
            if dataset == "last-seat"
            else [row[2] for row in DEMO_PLANS[dataset]]
        )
        directory = Path(tempfile.mkdtemp(prefix="island-enrollment-"))
        print(f"{dataset} generation {scope['allocationGeneration']} · {directory}")
        for name in terminals:
            file = directory / f"{name}.json"
            data = post(f"datasets/{dataset}/terminals/{name}/provision", scope)
            with file.open("x", encoding="utf-8") as output:
                file.chmod(0o600)
                json.dump(data, output)
            print(f"Created {file.name}")
    except URLError as exc:
        parser.exit(
            1,
            f"Demo setup interrupted ({exc}). Keep any issued files "
            "and check the ledger before retrying.\n",
        )


if __name__ == "__main__":
    main()
