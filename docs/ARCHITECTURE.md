# Architecture

Use one React client and one FastAPI process backed by SQLite. Run locally with npm and a Python virtual environment. The browser uses relative /api/v1 URLs. Vite proxies /api in development and preview. A deployed host must serve the built shell and route /api to FastAPI on the same origin. Use localhost or HTTPS for service workers. Keep the service self-contained at runtime.

## Boundaries

- `frontend/src/types` defines the public data and service contracts. The health check is the first implementation in `services`. Presentation code reads typed results and calls services.
- `domain` owns the pure one-request decision. `simulation` runs that decision against in-memory copies. `offline` will persist a terminal's identity, grants, rights and events through Dexie. `sync` will deliver the outbox and apply receipts.
- `backend/app/api` routes requests. `schemas` validates JSON with Pydantic. `services` owns transactions. `models` and `database` will hold SQLAlchemy mappings, constraints, sessions and seed data. `core` holds shared server settings.
- The server owns the registry, issuance and accepted ledger. A provisioned terminal owns the local decision for each of its rights. Central counts lag offline consumption. Keep allocated rights reserved through outages.
- Phase 01 implements the health route, connectivity view and production shell cache. Phase 02 adds a synchronous TypeScript engine with no browser or backend dependency. The [simulation service](../frontend/src/services/simulation.ts) exposes the [booking rules](DOMAIN_RULES.md) through simulated plans. Live storage and sync remain future work. See [API contract](API_CONTRACT.md) and [offline protocol](OFFLINE_PROTOCOL.md).

## Dependencies

Node 24 and npm 11 use the exact versions in `frontend/package-lock.json`. React and React DOM render the app. Vite, its React plugin, TypeScript and type declarations support the build. Tailwind and its Vite plugin handle styling. Motion, React Flow (@xyflow/react), Recharts with react-is and Lucide React support animations, topology, charts and icons. Dexie provides IndexedDB access. vite-plugin-pwa generates a Workbox service worker. ESLint, typescript-eslint and React Hooks rules cover linting. Vitest and Playwright cover units and Chromium.

Python 3.14 uses `backend/requirements.txt` for exact pins including transitive dependencies. FastAPI, Pydantic and Uvicorn provide the HTTP service. SQLAlchemy will use Python's SQLite driver. Pytest and HTTPX2 exercise the API. Ruff checks Python. Regenerate the cross-platform lock from the repository root with `uv pip compile backend/requirements.in --python-version 3.14 --universal --output-file backend/requirements.txt --no-header`. uv is a lock generation tool. Installation uses pip.
