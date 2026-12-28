# ISLAND engineering instructions

Read [progress entries](docs/progress/) and the [handoff](docs/HANDOFF.md) before starting. Follow the shared specification.

- [Product](docs/PRODUCT.md) and [architecture](docs/ARCHITECTURE.md)
- [Domain rules](docs/DOMAIN_RULES.md), [API contract](docs/API_CONTRACT.md), [offline protocol](docs/OFFLINE_PROTOCOL.md) and [simulation](docs/SIMULATION.md)
- [Design system](docs/DESIGN_SYSTEM.md), [test plan](docs/TEST_PLAN.md) and [demo script](docs/DEMO_SCRIPT.md)

## Ownership

Ayham owns product decisions. Codex is the sole implementation engineer for all frontend, backend, design, animation, offline, data, sync, testing, documentation and release work. Claude Code is temporarily inactive. Follow the current phase scope across the entire repository.

## Workflow

Start a feature branch from the latest merged main. Inspect the working tree and preserve unrelated changes. Never force-push or merge directly into main. Open a pull request with verification results. Document every new dependency in the architecture guide. Record each task in docs/progress/<phase-name>.md with status, changes, checks and next steps.

Use the [startup and verification commands](README.md). Keep simulations isolated, preserve the trusted-device accounting rules and use synthetic data. Follow the assigned phase.
