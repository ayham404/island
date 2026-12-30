# Engineering handoff

Ayham owns product decisions. Claude Code owns presentation and Codex owns engineering integration. See the [workflow](../AGENTS.md), [Phase 01 foundation](progress/phase-01.md), [Phase 02 report](progress/02-core-engine.md), [Phase 03 report](progress/03-visual-experience.md), [Phase 04 report](progress/04-backend.md) and [Phase 05 report](progress/05-offline-engine.md).

## Product film

`/film` plays the silent pitch film. Every frame is a function of the film clock and the numbers come from the simulation engine. The [film report](progress/09-product-film.md) lists the story, the provenance of each scene and the recording command.

## Phase 08 · Presentation release

The combined branch contains Phase 06 and Phase 07. Use the [final demo guide](FINAL_DEMO_GUIDE.md) for launch and recovery, and the [story guide](PRESENTATION_STORY.md) for presenter cues. The [release report](progress/08-demo-release.md) records the verification results. The default guided route uses the same booking, strategy, rescue and reconciliation rules as the working pages. The live terminal remains a separate, explicitly activated profile.

## Phase 06 · Live integration

Use the [Phase 06 integration guide](PHASE_06_INTEGRATION.md) for the demo, typed exports, subscriptions and recovery. The branch `codex/phase-06-real-integration` wires the terminal, operator and recovery views to the actual services. Keep the terminal monitor at application scope and the visual controls independent of durable state. Use the new service entry for Last Seat, Black Box, readiness and Smart Rescue.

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

The booking example uses disposable rights. For Phase 03, use the simulation service for all Crash Test decisions. Use the Phase 05 terminal services for operational bookings. Preserve the health check and production shell refresh test.

## Phase 04 · Backend boundary

The backend exposes [the v1 API](API_CONTRACT.md). The original two demos and the separate Last Seat demo are created explicitly. The server derives all counts from its own ledger. The existing health probe remains public. Phase 03 can run with the same simulation service and health route.

## Phase 05 · Terminal integration

1. Use the [frontend integration guide](PHASE_05_FRONTEND_INTEGRATION.md) for imports, service lifecycle, typed snapshots, subscription cleanup and receipt handling. The [Last Seat guide](LAST_SEAT_DEMO.md) covers the operator workflow.
2. Start the terminal service once when the operational view mounts. Provision only on explicit operator action using a terminal enrollment. Use the returned inventory to render seats and the booking result to populate a future boarding pass.
3. Bind pending counts, connectivity and sync progress to the services. The outbox retries automatically while the terminal is active. Keep rejected entries visible and surface recovery holds and invalid generations.
4. Test with two isolated profiles. Preserve the [offline protocol](OFFLINE_PROTOCOL.md), the simulation service and the public health route. Phase 06 connects the UI through dedicated hooks.
