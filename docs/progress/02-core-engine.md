# Phase 02 · Core business engine

**Branch** `codex/phase-02-core-engine` · 2026-12-29 · Base `645a5d4`

The [Phase 01 report](phase-01.md) records the foundation. Codex now owns implementation across the repository. Claude Code is temporarily inactive. The [handoff](../HANDOFF.md) includes working TypeScript examples and the plan for the next phase.

## Implementation

- [Domain](../../frontend/src/domain/index.ts) exports `validateCapacity`, `validateAllocationPlan`, `generateSyntheticRights`, `verifyConservation`, `isAvailable`, `remainingCapacity`, `consumeRight`, `decideBooking`, `processBooking` and `estimateSurvival`. A consumed right retains its owner and generation. Identical retries return the original operation. Conflicting reuse raises a typed error.
- [Simulation](../../frontend/src/simulation/index.ts) exports `recommend`, `recommendAllocation`, `forecastRequests`, `generateRequests`, `simulate`, `compare`, `compareStrategies` and `scenarioPresets`. [SimulationService](../../frontend/src/types/services.ts) retains the original plan and multi-plan calls and adds the detailed recommendation, single run and paired comparison.
- Each plan starts with a disposable pool. The simulator maintains a private index of branch balances and calls the same booking decision as `processBooking`. Inputs, rights and returned snapshots use readonly types. Results and timelines are independent of the browser, animations, network and server.
- The [domain rules](../DOMAIN_RULES.md) explain ownership, retry behavior and the survival estimate. The [simulation guide](../SIMULATION.md) describes the deterministic generator, validation, event ordering and all metric fields.

## Calculations

The allocation engine subtracts the reserve and normalizes hourly forecast rates. All-zero rates use equal weights. It floors each proportional share and assigns leftover rights by exact decimal remainder, then ascending branch ID. The comparison retains the current reserve by default. Forecast and observed demand are separate.

The seeded stream uses whole minute offsets. Counts represent the full outage. Each confirmation consumes one right. Fulfillment is 100 × completed / requests. Utilization is 100 × completed / initial allocation. A zero denominator yields null. Stranded capacity is min(unused allocated rights, waitlisted requests). Estimated values multiply counts by unit value in fils, with 1,000 fils per JOD. Survival minutes equal remaining rights / observed requests per minute, assuming the recent rate continues.

## Demonstration results

Executed all five presets through `compareStrategies` in Node using Vite's module loader. Each comparison used one request sequence and a 60-minute outage. Allocation order is Amman, Irbid, Aqaba, except for terminals A and B. The table reports actual baseline → recommended values.

| Preset | Requests | Allocation | Confirmed | Waitlisted | Unused | Stranded | Fulfillment | Change |
| --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| The Unexpected Rush | 100 | 34/33/33 → 60/30/10 | 74 → 100 | 26 → 0 | 26 → 0 | 26 → 0 | 74% → 100% | +26 points |
| The Wrong Prediction | 100 | 34/33/33 → 60/30/10 | 83 → 60 | 17 → 40 | 17 → 40 | 17 → 40 | 83% → 60% | −23 points |
| Over Capacity | 150 | 34/33/33 → 47/33/20 | 97 → 100 | 53 → 50 | 3 → 0 | 3 → 0 | 64.67% → 66.67% | +2 points |
| Two Terminals, One Outage | 14 | 6/4 → 5/5 | 10 → 10 | 4 → 4 | 0 → 0 | 0 → 0 | 71.43% → 71.43% | 0 points |
| Quiet Period | 0 | 34/33/33 → 34/33/33 | 0 → 0 | 0 → 0 | 100 → 100 | 0 → 0 | unavailable | unavailable |

All acceptance targets matched. The Rush baseline confirmed 34, 30 and 10 bookings. The holdout demonstrated the expected forecast failure. Over Capacity left three unused rights in Aqaba on the baseline. The two-terminal baseline confirmed six for A and four for B, with one and three waitlists respectively. Both plans consumed ten distinct rights with zero duplicate effects and zero oversold. Quiet Period kept the entire pool unused.

## Verification

Local WSL with Python 3.14.4 and Node 24.24.0. No dependency changes.

| Check | Result |
| --- | --- |
| ESLint, strict TypeScript, Vite production build | Passed |
| Vitest | 50 passed in 6 files, including 5 existing health tests |
| Generated scenarios | 150 comparisons, each repeated to check deterministic replay and conservation |
| Ruff and Pytest | Passed, 1 backend test |
| Playwright Chromium | 1 passed, live health, offline shell reload and recovery |

## Integration and limits

From `frontend/src/`, run a preset with the public service.

```ts
import { simulationService } from './services/simulation'
import { scenarioPresets } from './simulation'

const result = simulationService.compareStrategies(scenarioPresets.unexpectedRush.input)
const events = result.baseline.timeline
const changes = result.difference.byBranch
```

Phase 03 should connect the preset selector, controls, comparison and playback to these results. Use the [handoff examples](../HANDOFF.md) for explicit request sequences, alternative plans and currency formatting. The app currently displays connectivity. The engine runs in memory and caps each simulation at 100,000 rights and requests. It assumes isolated branches, interchangeable rights and no transfers. The two-terminal preset is a simulation. Actual offline booking, storage, server validation and sync require later phases.
