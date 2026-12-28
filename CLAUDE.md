# ISLAND engineering instructions

Read [progress entries](docs/progress/) and the [handoff](docs/HANDOFF.md) before starting. Use the same shared specification in both agent environments.

- [Product](docs/PRODUCT.md) and [architecture](docs/ARCHITECTURE.md)
- [Domain rules](docs/DOMAIN_RULES.md), [API contract](docs/API_CONTRACT.md), [offline protocol](docs/OFFLINE_PROTOCOL.md) and [simulation](docs/SIMULATION.md)
- [Design system](docs/DESIGN_SYSTEM.md), [test plan](docs/TEST_PLAN.md) and [demo script](docs/DEMO_SCRIPT.md)

## Ownership

Codex owns backend/, frontend/src/domain/, offline/, sync/, simulation/, services/, types/ and core tests. Claude owns frontend/src/components/, pages/, layouts/, styles/, assets/ and presentation and visualization features. Treat the entry point, shared build files and docs as integration surfaces. Coordinate changes before editing. Work in the other agent's modules only on an explicit integration assignment.

## Workflow

Start a feature branch from the agreed base in your own checkout. Inspect the working tree and preserve unrelated changes. Never force-push or merge directly into main. Open a pull request with verification results. Coordinate a single editor for each shared manifest, lockfile and documentation change. Document every new dependency in the architecture guide. Record each task in docs/progress/<phase-name>.md with status, changes, checks and next steps.

Use the [startup and verification commands](README.md). Keep simulations isolated, preserve the trusted-device accounting rules and use synthetic data. Follow the assigned phase.
