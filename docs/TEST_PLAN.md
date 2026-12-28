# Test plan

## Phase 01

Run the [README commands](../README.md) locally and on pull requests. Check Ruff, Pytest, ESLint, Vitest, strict TypeScript and the production Vite build. Verify live health returns 200 with an uncached JSON body. Test invalid payloads, HTTP failures and network errors. Playwright starts the real server and preview, checks connectivity, reloads the cached shell offline and waits for a live recovery probe.

## Future acceptance tests

| Layer | Cases |
| --- | --- |
| Vitest domain | Exercise the last right, exhausted waitlists, stable selection and one-time consumption. |
| Vitest simulation | Check zero forecast, fractional weights, tied remainders, low capacity, invalid inputs, empty demand, partial plans and deterministic replay. Assert both runs in the demo script and isolation from live state. |
| Pytest SQLite | Compete for the final grant across transactions. Check rollback, ownership, unique consumption, dataset isolation, exact retries, changed payloads, sequence gaps, forged IDs and rejection receipts. Reopen the database between retries. |
| IndexedDB | Fail a transaction before commit, open two tabs, replay a grant, reload mid-outage and delete local state. Verify no rights return and missing storage blocks bookings. |
| Sync | Drop a response after server commit, retry, reconnect twice and interrupt receipt storage. Check ordering, pending counts, rejection visibility and one business effect per event. |
| Playwright | Exercise both isolated profiles in the ten-right demo. Disconnect each browser, refresh, reconnect and verify the final ledger, stale labels, incident replay and zero duplicates. Test narrow screens, keyboard navigation and reduced motion. |

Keep fixtures synthetic and reset only isolated test stores. Compare raw events, unique consumed right IDs and receipts against UI counts. See [demo script](DEMO_SCRIPT.md) for exact inputs and expected totals.
