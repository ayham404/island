# Architecture

Use one React client and one FastAPI process backed by SQLite. Run locally with npm and a Python virtual environment. The browser uses relative /api/v1 URLs. Vite proxies /api in development and preview. A deployed host must serve the built shell and route /api to FastAPI on the same origin. Use localhost or HTTPS for service workers. Keep the service self-contained at runtime.

## Boundaries

- `frontend/src/types` defines the public data and service contracts. The health check is the first implementation in `services`. Presentation code reads typed results and calls services.
- `domain` owns the pure one-request decision. `simulation` runs that decision against in-memory copies. `offline` persists a terminal's identity, grants, rights and events through Dexie. `sync` delivers the outbox and applies receipts.
- `backend/app/api` routes requests and scopes each transaction. `schemas` validates JSON with Pydantic. `services` implements the ledger, enrollment, ingestion and reports. `models` and `database` hold SQLAlchemy mappings, constraints and sessions. `core` supplies UTC timestamps.
- The server owns the registry, issuance and accepted ledger. A provisioned terminal owns the local decision for each of its rights. Central counts lag offline consumption. Keep allocated rights reserved through outages.
- Phase 01 implements the health route, connectivity view and production shell cache. Phase 02 adds a synchronous TypeScript engine with no browser or backend dependency. The [simulation service](../frontend/src/services/simulation.ts) exposes the [booking rules](DOMAIN_RULES.md) through simulated plans. Phase 04 adds the central ledger and sync receiver. Phase 05 implements browser persistence and the sender. See the [API contract](API_CONTRACT.md) and [offline protocol](OFFLINE_PROTOCOL.md).

## Central ledger

The [SQLAlchemy models](../backend/app/models/ledger.py) use one current dataset generation per dataset and one business event per generation. Each event owns its branch registry, enrolled terminals, rights and bookings. The demo reset retires the old generation and creates a new event in one transaction. Old rows remain isolated.

- `dataset_generations`, `business_events` and `branches` define the event scope. The event fixes the capacity and synthetic price in fils.
- `terminals` stores branch membership, enrollment metadata, a credential digest, sequence cursor and recovery hold. `allocations` records grants with unique idempotency keys.
- `resource_rights` has one row per capacity slot. A composite foreign key and bounded, unique ordinal enforce capacity. A nullable grant and owner pair identifies central availability. A second composite key binds assigned rights to the grant and terminal.
- `booking_operations` uses globally unique event IDs, a unique terminal sequence and a unique event/right pair. A composite foreign key enforces ownership. Confirmations and waitlists share a table with a checked discriminator. A waitlist has a null right. Consumption is the existence of a confirmed operation.
- `sync_batches` and `sync_receipts` retain each attempt, server timestamp, payload fingerprint and decision. `connectivity`, `incidents` and `operational_events` record observed contact, reported timing and administrative activity.

## Initialization and migration

The [database session](../backend/app/database/session.py) opens `backend/island.sqlite3` by default. Set `ISLAND_DB_PATH` to a dedicated local file to override it. SQLite foreign keys are enabled on every connection. The first startup creates the schema in an empty database and sets `PRAGMA user_version = 2`. Starting with a Phase 04 version 1 file adds nullable `terminals.activated_at` and `booking_operations.requested_right_id` in one transaction. Existing grants, bookings and receipts remain intact. Startup rejects a nonempty unversioned file or an unsupported version. Demo initialization is explicit.

For schema changes, back up the file with the server stopped. Add a versioned migration that checks the previous version, applies changes in one transaction, verifies foreign keys and accounting, and advances `user_version` only on success. Test against a populated copy before rollout. SQLAlchemy `create_all` handles the initial schema only.

Writes start with `BEGIN IMMEDIATE` before checking ownership or allocating rights. SQLite serializes competing writers. A batch commits its accepted operations, rejections, receipts, cursor, audit and contact together. An unexpected database failure rolls back the entire transaction. Read requests use one consistent snapshot. SQLite waits up to five seconds for a lock before the API returns a retryable 503.

## Dependencies

Node 24 and npm 11 use the exact versions in `frontend/package-lock.json`. React and React DOM render the app. Vite, its React plugin, TypeScript and type declarations support the build. Tailwind and its Vite plugin handle styling. Motion, React Flow (@xyflow/react), Recharts with react-is and Lucide React support animations, topology, charts and icons. Dexie provides IndexedDB access. vite-plugin-pwa generates a Workbox service worker. ESLint, typescript-eslint and React Hooks rules cover linting. Vitest and Playwright cover units and Chromium.

The product film adds no npm or Python packages. `frontend/scripts/record-film.ts` drives the existing Playwright Chromium and needs an FFmpeg build with libx264 on the path only when recording an MP4. FFmpeg is a local tool and is not part of the app or its bundle.

Python 3.14 uses `backend/requirements.txt` for exact pins including transitive dependencies. FastAPI, Pydantic and Uvicorn provide the HTTP service. SQLAlchemy will use Python's SQLite driver. Pytest and HTTPX2 exercise the API. Ruff checks Python. Regenerate the cross-platform lock from the repository root with `uv pip compile backend/requirements.in --python-version 3.14 --universal --output-file backend/requirements.txt --no-header`. uv is a lock generation tool. Installation uses pip.
