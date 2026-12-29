# ISLAND engineering instructions

Read [progress entries](docs/progress/) and the [handoff](docs/HANDOFF.md) before starting. Follow the shared specification.

- [Product](docs/PRODUCT.md) and [architecture](docs/ARCHITECTURE.md)
- [Domain rules](docs/DOMAIN_RULES.md), [API contract](docs/API_CONTRACT.md), [offline protocol](docs/OFFLINE_PROTOCOL.md) and [simulation](docs/SIMULATION.md)
- [Design system](docs/DESIGN_SYSTEM.md), [test plan](docs/TEST_PLAN.md) and [demo script](docs/DEMO_SCRIPT.md)

## Ownership

Ayham owns product decisions. Codex owns the Phase 08 release across frontend, backend, presentation, testing, startup and documentation. Preserve the integrated Phase 06 services and Claude Code's Phase 07 design.

Use independent branches and checkouts. Phase 08 uses `codex/phase-08-demo-release` from the combined Phase 07 integration branch. Use the [final demo guide](docs/FINAL_DEMO_GUIDE.md), [Phase 06 guide](docs/PHASE_06_INTEGRATION.md) and [handoff](docs/HANDOFF.md) for integration.

## Workflow

Start a feature branch from the latest merged main. Inspect the working tree and preserve unrelated changes. Never force-push or merge directly into main. Open a pull request with verification results. Document every new dependency in the architecture guide. Record each task in docs/progress/<phase-name>.md with status, changes, checks and next steps.

Use the [startup and verification commands](README.md). Keep simulations isolated, preserve the trusted-device accounting rules and use synthetic data. Follow the assigned phase.
