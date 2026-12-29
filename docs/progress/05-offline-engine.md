# Phase 05 · Offline engine and The Last Seat

**Branch** `codex/phase-05-offline-engine` · 2026-12-29 · Base `ceb4eb3`, containing Phase 04 commit `1a448b4`

Claude Code owns the parallel visual experience. The operational engine and tests use the production shell without modifying React pages. See the [frontend integration guide](../PHASE_05_FRONTEND_INTEGRATION.md), [demo instructions](../LAST_SEAT_DEMO.md), [protocol](../OFFLINE_PROTOCOL.md) and [API contract](../API_CONTRACT.md).

## Implementation

- [Terminal services](../../frontend/src/services/terminal.ts) expose provisioning, booking, connectivity, synchronization, recovery and survival estimates. The standalone production module is cached with a content revision. The service worker continues to exclude API fallback.
- [Dexie](../../frontend/src/offline/database.ts) stores the terminal profile, grant membership, inventory, consumption, operations, receipts, incidents and timeline. Pending operations are indexed by status and sequence. A missing profile or incomplete ledger prevents booking.
- [Booking](../../frontend/src/offline/booking.ts) uses the Phase 02 decision function in the same transaction as the local write. A specific request cannot substitute another right. Synthetic passenger display names stay local.
- The [monitor](../../frontend/src/sync/monitor.ts) probes live health and uses a Web Lock to serialize tab senders. The [outbox](../../frontend/src/sync/outbox.ts) sends up to 100 events at a time, applies individual receipts and retains rejections for review.
- [Activation](../../backend/app/services/activation.py) adds a one-time terminal claim after operator provisioning. The [flight demo](../../backend/app/services/airways.py) imports 31 confirmed records through the normal ingestion checks. The [SQLite migration](../../backend/app/database/session.py) upgrades Phase 04 files from version 1 to 2. Version 1 wire events still work.

## Verification

Local WSL, Python 3.14.4, Node 24.24.0, Chromium through Playwright. The suite used isolated SQLite files and browser profiles. Ruff, ESLint, strict TypeScript and production build passed. Pytest passed 46 tests, Vitest passed 54, and Playwright passed 21 including the original shell test.

| Scenario | Measured result |
| --- | --- |
| Two disconnected terminals | A confirmed six and waitlisted one. B confirmed four and waitlisted three. Both reloaded offline with seven pending. The server retained 14 requests, 10 distinct confirmed rights and four waitlists after 28 duplicate acknowledgements. |
| IS-101, A owns 6C | A confirmed, B waitlisted. Both reloaded with one pending each. The server retained 32 confirmations, one waitlist and one consumption of 6C after four duplicates. |
| IS-101, B owns 6C | A waitlisted, B confirmed. The new generation retained the same totals after four duplicates. |
| Lost HTTP response | The server committed one booking. The client kept one pending operation and applied the duplicate receipt on retry. The server retained one booking. |
| Interrupted sender and restart | Reload resumed a pending operation. Closing and reopening Chromium offline preserved a consumed right and the outbox. A second request for that right waitlisted. |
| Two tabs | Repeating a stable ID produced one effect. Ten competing requests for another right produced one confirmation and nine waitlists. Concurrent senders delivered 11 distinct operations once. |
| Backend shutdown | Uvicorn stopped while Chromium still reported online. A new booking stayed local until the restarted backend accepted it. |

The browser suite also exercised invalid and interrupted activation, a second claim from another browser, missing stores, aborted writes, stale generation, authentication failure, malformed receipts, permanent rejection, a 101-item queue, and survival estimates.

## Limits and handoff

The trusted-device model assumes retained persistent storage. A fully cloned client can make conflicting local promises. The server still enforces one confirmation per right. Clearing all site data removes local evidence, but the server refuses a second activation. Lost enrollments require manual reconciliation. The active page runs automatic retries. A closed browser does not send events.

The service layer is ready for Claude's presentation work. Connect the [public interfaces](../PHASE_05_FRONTEND_INTEGRATION.md) to the terminal view and preserve the separate simulation flow. Verify physical devices on a private trusted HTTPS origin, including network loss, refresh, restart and recovery. Physical devices have yet to be tested.
