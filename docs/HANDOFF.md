# Engineering handoff

Ayham owns product decisions. Claude Code implements the Phase 03 frontend while Codex implements the Phase 04 backend on `codex/phase-04-backend`. See the [workflow](../AGENTS.md), [Phase 01 foundation](progress/phase-01.md), [Phase 02 report](progress/02-core-engine.md) and [Phase 04 report](progress/04-backend.md).

## Phase 03 · Interactive Crash Test

Claude Code owns the Crash Test controls, strategy comparison and timeline playback using the [design system](DESIGN_SYSTEM.md). Use the [simulation contract](SIMULATION.md) for units and the [demo script](DEMO_SCRIPT.md) for the journey. Keep playback state in the presentation layer and simulations independent of the central database.

The examples below use imports relative to `frontend/src/`. From a component in `src/features/`, change `./` to `../`.

### Run a preset and compare strategies

```ts
import { simulationService } from './services/simulation'
import { scenarioPresets, forecastRequests, type SimulationInput } from './simulation'

const preset = scenarioPresets.unexpectedRush
const input: SimulationInput = { ...preset.input, bookingValueMinor: 12500 }
const comparison = simulationService.compareStrategies(input)
const { baseline, recommended, difference, outcome, recommendation } = comparison
const { weights, summary } = recommendation
const branchRows = input.branches?.map(branch => ({
  name: branch.name,
  before: baseline.byBranch[branch.id],
  after: recommended.byBranch[branch.id],
  change: difference.byBranch[branch.id],
}))
const holdout = simulationService.compareStrategies(scenarioPresets.wrongPrediction.input)
```

List `Object.values(scenarioPresets)` in the preset selector. Clone a preset before editing nested values. Keep observed counts separate from the hourly forecast. Bind totals, branch rows and outcome to the returned data. A null percentage means no applicable denominator. Show the negative change in the holdout and the branch shifts in the two-terminal run.

### Recommend, simulate and compare alternatives

```ts
const forecast = {
  capacity: input.capacity,
  hourlyDemand: input.hourlyDemand,
  forecastMinutes: input.durationMinutes,
}
const proposal = simulationService.recommendAllocation(forecast, input.currentAllocation)
const projected = { ...input, observedRequests: forecastRequests(forecast, input.durationMinutes) }
const single = simulationService.simulate(projected, proposal.recommended)
const alternatives = simulationService.compare(projected, [input.currentAllocation, proposal.recommended])
const sameSequence = alternatives.requests
```

For a new manual plan, pass a complete allocation record to `compare`. To apply a proposal in the controls, copy `proposal.recommended` into the draft allocation. Keep live grants outside the simulation. When editing the demand or duration, discard any previous explicit request sequence and generate a fresh one. Catch `DomainError` and show its message beside the invalid controls.

### Playback and value formatting

```ts
import type { SimulationEvent } from './simulation'

const timeline: readonly SimulationEvent[] = recommended.timeline
const cursor = 12
const visibleEvents = timeline.slice(0, cursor)
const lastConfirmation = visibleEvents.filter(event => event.type === 'BOOKING_CONFIRMED').at(-1)
const value = new Intl.NumberFormat('en-JO', {
  style: 'currency', currency: 'JOD', minimumFractionDigits: 3, maximumFractionDigits: 3,
}).format(recommended.processedValueMinor / 1000)
```

Use `sequence` to advance one event at a time, including events at the same minute. Start with the allocation in `SIMULATION_STARTED`. Apply booking events using their `remaining` value. Pause by stopping cursor updates. Seek or replay from the start using a prefix of the timeline. Use the final result for totals. Render processed and waitlisted values separately.

### Booking and survival services

```ts
import { estimateSurvival, generateSyntheticRights, processBooking } from './domain'
import type { BookingState } from './domain'

const resource = { resourceId: 'demo-tour', capacity: 10 }
const state: BookingState = {
  resource, rights: generateSyntheticRights(resource, { A: 6, B: 4 }), operations: new Map(),
}
const request = { resourceId: resource.resourceId, ownerId: 'A', eventId: 'demo-1', requestedAt: 0 }
const first = processBooking(state, request)
const retry = processBooking(first.state, request)
const estimate = estimateSurvival({
  remainingRights: 5, observedRequests: 3, observationMinutes: 10, minimumSamples: 2,
})
```

The booking example uses disposable rights. A future terminal will load provisioned rights, preserve operation IDs and commit the returned state with its outbox. For Phase 03, use the simulation service for all Crash Test decisions. Display the survival estimate only with a measured rate and available estimate. Preserve the health check and production shell refresh test.

## Phase 04 · Backend boundary

The backend exposes [the v1 API](API_CONTRACT.md). The two demo datasets are created explicitly. The server derives all counts from its own ledger. The existing health probe remains public. Phase 03 can run with the same simulation service and health route.

## Phase 05 · Terminal integration

1. Have the operator initialize and provision each profile once. Save the returned identity, credential, scope, grants and rights in one local transaction. Preserve applied grant IDs and consumption history. Treat a missing local store as a recovery case.
2. Extend the wire types using the [migration notes](API_CONTRACT.md). Keep `TerminalIdentity` intact. Include `businessEventId`, `allocationGeneration` and `payloadVersion` on each queued operation. Keep the original event and its sequence across retries.
3. Send chronological batches of at most 100 operations with the terminal bearer credential. Use the ordered receipts to acknowledge accepted and duplicate operations, retain permanent rejections and retry gaps. On a lost response or HTTP 503, resend the same payload. Stop on stale enrollment or recovery hold.
4. Post measured pending counts to heartbeat. Report incident timing separately and use the recovery timeline for replay. Use the operator credential only for administrative requests. Follow the [offline protocol](OFFLINE_PROTOCOL.md) and exercise two separate browser profiles.
