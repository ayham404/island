# ISLAND engineering instructions

Read [progress entries](docs/progress/) and the [handoff](docs/HANDOFF.md) before starting. Follow the shared specification.

- [Product](docs/PRODUCT.md) and [architecture](docs/ARCHITECTURE.md)
- [Domain rules](docs/DOMAIN_RULES.md), [API contract](docs/API_CONTRACT.md), [offline protocol](docs/OFFLINE_PROTOCOL.md) and [simulation](docs/SIMULATION.md)
- [Design system](docs/DESIGN_SYSTEM.md), [test plan](docs/TEST_PLAN.md) and [demo script](docs/DEMO_SCRIPT.md)

## Ownership

Ayham owns product decisions. Claude Code owns Phase 03 design, frontend components, animation, simulation visualization and presentation. Codex owns Phase 04 backend architecture, SQLite, registration, allocation, provisioning, sync ingestion, reporting, backend tests and shared coordination documentation.

Use independent branches and checkouts. Codex works on `codex/phase-04-backend` and leaves frontend files, dependency manifests and lockfiles to Claude. Claude leaves backend files to Codex. Coordinate any shared contract changes in the pull requests and use the [handoff](docs/HANDOFF.md) for the integration boundary.

## Workflow

Start a feature branch from the latest merged main. Inspect the working tree and preserve unrelated changes. Never force-push or merge directly into main. Open a pull request with verification results. Document every new dependency in the architecture guide. Record each task in docs/progress/<phase-name>.md with status, changes, checks and next steps.

Use the [startup and verification commands](README.md). Keep simulations isolated, preserve the trusted-device accounting rules and use synthetic data. Follow the assigned phase.
