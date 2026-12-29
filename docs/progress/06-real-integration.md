# Phase 06 · Real system integration and resilience

Branch `codex/phase-06-real-integration` · 2026-12-29 · Base `d58ba86` · Contract checkpoint `2f222b0`

PR #5 was merged into main. The base includes the foundation, Crash Test engine, Phase 03 interface, Phase 04 server and Phase 05 persistent terminal. The [integration guide](../PHASE_06_INTEGRATION.md) gives the operator runbook and Claude's exact imports.

## Implementation

- Business Terminal keeps the preview until explicit activation. The [terminal hook](../../frontend/src/features/terminal/useTerminal.ts) reads the local ledger, inventory, survival estimate and outbox. App startup resumes an existing enrollment on other routes too. A confirmed booking follows the same IndexedDB transaction online and offline.
- The [operator API](../../backend/app/api/operator.py) separates a transient operator code and scoped cookie from administrative and enrollment bearer credentials. The [demo CLI](../../backend/app/demo.py) issues one-time files from the backend shell. The Command Center polls reports, exposes last-known inventory and marks stale pending counts unknown.
- The [Last Seat controller](../../frontend/src/services/operator.ts) checks real connectivity, resolves the seat to a right, books through the terminal and supports generation-checked owner reversal. The operator must issue fresh enrollments after reset.
- [Black Box](../../frontend/src/services/blackBox.ts) uses the existing persistent journal with added allocation and request events. Replay uses device sequence and distinguishes receipt time. The server report supports a separate counterfactual for settled interchangeable demand.
- [Allocation analysis](../../frontend/src/simulation/strategies.ts) evaluates three plans. Exact search maximizes the lowest fulfillment rate for bounded cases. A bounded candidate comparison handles larger cases with an explicit approximation flag. Readiness is mean fulfillment over demand-bearing scenarios, with optional weights. The [rescue simulation](../../frontend/src/simulation/rescue.ts) holds interrupted transfers until reconciliation and refuses disconnected transfers.
- Phase 03 layout and animation components remain in place. The changes add service hooks and wire the terminal, dashboard, recovery and comparison pages. The production bundle exports the new service entry alongside the original terminal entry. No new dependencies or database schema changes were required.

## Verified behavior

| Exercise | Observed result |
| --- | --- |
| IS-101 · B requests first · A owns 6C | B waitlisted, A confirmed. After offline refresh and recovery, 32 confirmed, one waitlisted and one 6C confirmation. |
| IS-101 · B requests first · B owns 6C | B confirmed, A waitlisted. Same final totals in a fresh generation. |
| Two terminals · seven requests each | Ten confirmed, four waitlisted. Two repeat deliveries returned 28 duplicate receipts with unchanged totals. |
| Lost sync reply | The server committed one booking, the client retained it pending and a duplicate receipt settled the retry. |
| Recorded demand | Five confirmed and one waitlisted. Equal allocation would confirm six in simulation. The server stayed at five confirmed. |
| Reference demand pair | Equal confirmed 74 and 83. Forecast confirmed 100 and 60. Robust confirmed 80 and 80. Their readiness scores were 78.5, 80 and 80. |
| Smart Rescue | Simulated transfer of 20 of 30 rights, held during interruption. A confirmed 20 after reconciliation. B used the other ten. All 30 were distinct. |

## Verification

The isolated WSL checkout used Python 3.14, Node 24 and Chromium. Ruff and ESLint passed. Pytest passed 48 tests, Vitest passed 138 and Playwright passed 47. Strict TypeScript, production build, service worker generation and documentation checks passed. The build emitted the existing React compiler runtime directive warning. The CLI smoke test exercised all three datasets and reversal against a temporary real SQLite database. The browser tests include separate contexts, offline refresh, a persistent browser restart, a real backend restart, concurrent tabs, lost responses and invalid generations.

Phase 03 identified Windows ANSI color escapes in Uvicorn's startup line as the restart test timeout cause. The test now passes `--no-use-colors` to the child process. The restart passed on WSL. Native Windows remains unverified.

## Presentation limits

Use a production preview, separate retained profiles and a reachable HTTPS origin for physical devices. Physical devices were not tested. A disconnected terminal cannot send new counts. The server can display only last-known information. The outbox needs an active tab. Storage loss or a retired generation requires explicit recovery. Operator sessions are local to one process and expire on restart. Playback is per terminal. Smart Rescue and counterfactual outcomes are simulations. Drain both queues before retiring a demo generation.
