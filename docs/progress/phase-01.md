# Phase 01 · Project foundation and shared specification

**Branch** `codex/phase-01-foundation` · 2026-12-28

The initial checkout contained a README and Python ignore rules. This phase adds the monorepo, shared contracts, health check, production shell and CI. See the [startup guide](../../README.md) for Windows and Linux commands.

## Files and decisions

- Root [AGENTS.md](../../AGENTS.md) and [CLAUDE.md](../../CLAUDE.md) share ownership and workflow. The root environment example configures the Vite proxy. Updated README and ignore rules cover local setup and generated files.
- [backend](../../backend/) contains FastAPI, the Pydantic health schema, pinned Python dependencies, Ruff and Pytest. SQLite with SQLAlchemy will hold the central ledger.
- [frontend](../../frontend/) contains React, strict TypeScript, Tailwind, Vite, npm lockfile, lint and test configuration. A production service worker caches the shell. A live, uncached request drives the status label. The [types](../../frontend/src/types/) define the future interfaces.
- [Shared specifications](../) cover the product, architecture, API, domain, offline protocol, simulation, design, test plan, demo and handoff. The [workflow](../../.github/workflows/ci.yml) runs checks on pull requests and pushes to main.

## Local evidence

Ubuntu 26.04 under WSL, Python 3.14.4, Node 24.24.0 and npm 11.21.3. Installed npm dependencies with npm ci and synced the Python virtual environment from the pinned requirements. Node and Chromium's missing NSS and NSPR libraries were supplied locally under /tmp. Native Windows execution remains unverified.

| Check | Result |
| --- | --- |
| Python dependency check and Ruff | Passed |
| Uvicorn and GET /api/v1/health | HTTP 200, JSON status ok, Cache-Control no-store |
| Pytest | 1 passed |
| ESLint and npm dependency tree | Passed |
| Vitest | 5 passed |
| TypeScript and production Vite build | Passed, five shell entries precached |
| Playwright Chromium | 1 passed, live health, offline refresh and reconnect |

## Remaining work

Phase 01 exposes only health. The simulation, registry, ledger, provisioning, booking, IndexedDB persistence, synchronization, incident reports and product views are specified for later phases. Demo totals are calculated acceptance targets. The trusted-device model requires persistent local data. The [handoff](../HANDOFF.md) defines the next independent branches and integration sequence.
