# Engineering handoff

Ayham owns product decisions. Codex and Claude Code use independent branches and checkouts. See [ownership and workflow](../AGENTS.md) and the [Phase 01 report](progress/phase-01.md).

## Shared baseline

Use the Phase 01 PR head until Ayham approves the merge, then branch from updated main. The running app exposes health only. The contracts in [domain.ts](../frontend/src/types/domain.ts), [simulation.ts](../frontend/src/types/simulation.ts) and [services.ts](../frontend/src/types/services.ts) are the integration boundary. Coordinate changes to those files before either agent consumes a revised shape.

## Next tasks after approval

**Claude · claude/crash-test-ui**

1. Build the Business Crash Test controls, plan comparison and holdout view in presentation directories. Use the [design system](DESIGN_SYSTEM.md) and [demo inputs](DEMO_SCRIPT.md).
2. Accept a SimulationService via props. Derive displayed metrics from Comparison. Use isolated fixtures for component development and label mock data. Expose validation errors and unknown estimates.
3. Prepare the terminal and Command Center presentation from typed snapshots. Show stale information with its timestamp. Coordinate entry point integration with Codex.

**Codex · codex/crash-test-engine**

1. Implement the pure single-request rule in domain/ and the forecast allocator, deterministic request stream and comparison in simulation/. Verify the [two simulation runs](DEMO_SCRIPT.md) with Vitest and test isolation.
2. Publish the SimulationService implementation for Claude. Agree on an integration PR to wire the entry point.
3. In subsequent branches, build SQLite issuance and receipt transactions, Dexie provisioning and the outbox, then recovery and incident reporting. Verify the two-profile outage with Playwright before presenting the live demo.

The [test plan](TEST_PLAN.md) lists the acceptance checks. Record individual progress entries and link the PRs before handing off.
