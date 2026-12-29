# Phase 04 · Central backend and resource ownership

**Branch** `codex/phase-04-backend` · 2026-12-29 · Base `28ae03c`

Claude Code owns the parallel Phase 03 frontend. Codex implemented the backend, tests and coordination documentation. The [Phase 01](phase-01.md) and [Phase 02](02-core-engine.md) reports preserve the previous milestones.

## What runs

- [Database](../../backend/app/database/session.py) initializes a persistent, versioned SQLite file. The [models](../../backend/app/models/ledger.py) cover dataset generations, business events, branches, terminals, allocations, rights, booking operations, waitlists, batches, receipts, connectivity, incidents and operational audit.
- [Admin routes](../../backend/app/api/admin.py) initialize and reset demos, register terminals, issue grants, provision devices, place lost enrollments on hold and return dashboards and recovery reports.
- [Terminal routes](../../backend/app/api/terminal.py) ingest batches, record measured pending counts and accept client-reported incident timing. [Ingestion](../../backend/app/services/ingestion.py) independently checks ownership, event scope, generation, version, sequence and prior decisions.
- [Architecture](../ARCHITECTURE.md) documents constraints and migration. The [API guide](../API_CONTRACT.md) gives all endpoints, request and response examples, error cases and the Phase 05 wire changes.

## Ownership and retries

Each grant reserves unique rights in a serialized SQLite transaction. A confirmation references the assigned terminal's right through a composite foreign key. A unique event/right constraint makes double consumption impossible in the ledger. Central availability excludes all assigned rights, including those held by disconnected terminals. A waitlist consumes nothing.

The server records each batch and receipt with the business effects. Identical accepted operations return duplicate with the original decision time. Conflicting use of an event ID is rejected. A permanent rejection is retained. A sequence gap can be retried. Unexpected transaction failures roll back all writes. An operator can retire a demo generation explicitly. Old credentials and old event scopes cannot book into its successor.

## Run the demo

Use the [startup guide](../../README.md) to set the administrator token, start Uvicorn and call `POST /api/v1/demo/initialize`. The server creates the 100-right branch plan and the 10-right A/B plan. A repeated initialization preserves existing state. For the smaller demo, call `POST /api/v1/datasets/two-terminals/terminals/A/provision` and repeat for B with the scope returned by initialization.

Example request with an illustrative event ID.

```json
{"businessEventId":"event-demo-1","allocationGeneration":1}
```

Persist each enrollment in its own device profile. Use its credential and identity for `POST /api/v1/sync`. The [batch example](../API_CONTRACT.md#batch-synchronization) includes a retry and a new waitlist. After local loss, request an administrative hold and investigate outstanding rights. Re-provisioning is blocked.

## Verification

Local WSL, Python 3.14.4, SQLite 3.46.1, Node 24.24.0. Tests used isolated database files.

| Check | Result |
| --- | --- |
| Ruff and Pytest | Passed, 42 backend tests |
| ESLint, strict TypeScript and production build | Passed |
| Vitest | 50 passed |
| Playwright Chromium | 1 passed, health, offline shell reload and recovery |
| Live Uvicorn restart and repeat submission | 14 accepted before restart, 14 duplicate acknowledgements after restart |
| SQLite inspection | Schema version 1, integrity check ok, zero foreign key violations |

The Pytest acceptance scenario submitted seven requests per terminal, then replayed both batches twice. The ledger retained **14 requests, 10 confirmations, four waitlists, zero oversold rights and zero repeated effects**. A confirmed six and waitlisted one. B confirmed four and waitlisted three. The server recorded 28 duplicate acknowledgements without changing booking totals. The 12,500-fils synthetic unit value yielded 125,000 fils processed and 50,000 fils waitlisted.

The separate HTTP restart check verified 14 stored operations and ten distinct consumed IDs after reconnecting to the same SQLite file. The review also checked simultaneous grants, competing confirmations, rollback during the second insert, old event scope isolation and stale pending counts.

An independent concurrency check submitted nine batches across the three-branch demo with six workers. It observed 118 accepted operations and 236 duplicates. Direct SQLite queries verified 118 unique operation IDs, 100 distinct consumed rights, zero owner mismatches and no foreign key violations. The dashboard showed 100 confirmations and 18 waitlists.

## Limits and next phase

The MVP trusts provisioned devices and persistent local storage. A compromised or cloned terminal can make conflicting offline promises. The central ledger accepts only one consumption per right. The operator token and one-time terminal credential provide basic demo separation. Lost enrollment recovery requires manual reconciliation. Reports describe observed contacts, per-terminal sequence and client-reported incident timing. The full recovery report is intended for demo-sized datasets.

Phase 05 should implement IndexedDB provisioning, persistent rights and the browser outbox, then connect heartbeats and recovery. Follow the [handoff](../HANDOFF.md) for the wire changes. The real two-browser offline booking demonstration depends on that work.
