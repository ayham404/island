# Test plan

## Phase 01

Run the [README commands](../README.md) locally and on pull requests. Check Ruff, Pytest, ESLint, Vitest, strict TypeScript and the production Vite build. Verify live health returns 200 with an uncached JSON body. Test invalid payloads, HTTP failures and network errors. Playwright starts the real server and preview, checks connectivity, reloads the cached shell offline and waits for a live recovery probe.

## Phase 02

Run `npm test` in frontend/. The domain suite checks ownership, stable selection, exhaustion, retries, collisions, missing operation records and conservation. The survival suite checks rate windows, insufficient history, zero demand, exhaustion and high rates. The allocation suite checks exact decimal rounding, ties, reserves, low capacity, invalid inputs and forecast isolation.

Simulation tests cover all five presets, integer fils, stable event order, explicit streams, shared demand, unchanged inputs and negative outcomes. A seeded generator produces 150 scenarios with varied capacities, branch counts, demand, reserves and durations. Each comparison runs twice. Check identical replay, unique consumed rights, nonnegative balances, request totals, value totals and conservation for both plans.

## Phase 04

Run `python -m pytest` from backend/ with the virtual environment active. Each test uses a temporary SQLite file. Test registration, isolated grants, retry keys, one-time provisioning, holds, stale generations, competing writes, rollback, process restart, independent ownership, partial batches and receipt replay. Check server observations and incident timing separately from client clocks.

The two-terminal acceptance test sends seven requests from each terminal and replays both batches twice. Check the 14 accepted rows, 10 distinct consumed IDs, four waitlists, 28 duplicate acknowledgements and unchanged value totals. See the [Phase 04 report](progress/04-backend.md) for results.

## Phase 05

Run the production build before Playwright. The tests use an isolated SQLite file, a generated operator token, a running FastAPI server and the production preview. The test harness imports the precached service entry into the real shell. It uses separate contexts for terminals and same-context tabs for concurrency.

- Verify the 10-right workload, both 6C ownership generations and two deliberate replays of each original wire batch. Check server counts and distinct consumed right IDs.
- Close and reopen Chromium using a retained profile while offline. Verify local consumption and pending operations. Test a failed IndexedDB write, missing stores and one-time activation.
- Drop a committed reply, interrupt a sender, alter an acknowledgement and exercise mixed success. Verify the original ID, pending state and server totals. Send 101 events across the 100-item boundary.
- Shut down and restart Uvicorn while the browser remains online. Check automatic recovery, stale-generation holds, credential failure and survival samples. See the [Phase 05 report](progress/05-offline-engine.md).

## Future acceptance tests

| Layer | Cases |
| --- | --- |
| Phase 03 UI | Verify controls, plan comparison, replay, pause, resume and seek against engine results. Check empty demand and the forecast failure preset. |
| Terminal UI | Verify the seat states, pending and rejected indicators, boarding pass content, keyboard navigation, reduced motion and recovery replay. |
| Physical devices | Use separate devices on a trusted HTTPS origin. Disconnect each from the backend, refresh and compare the final ledger with local operations. |

Keep fixtures synthetic and reset only isolated test stores. Compare raw events, unique consumed right IDs and receipts against UI counts. See [demo script](DEMO_SCRIPT.md) for exact inputs and expected totals.
