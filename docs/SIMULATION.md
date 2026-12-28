# Business Crash Test

The [simulation module](../frontend/src/simulation/index.ts) exports the engine and the [simulation service](../frontend/src/services/simulation.ts) implements `SimulationService`. All calls are synchronous. The engine uses synthetic rights, inputs and an internal event buffer for each run. It works in a test process without React, clocks, network access or persistent storage.

## Inputs and validation

`Scenario` contains capacity, hourly forecast rates, observed request totals and outage duration. `SimulationInput` adds the current allocation. Branch IDs are the keys of the rate, count and allocation records. Supply `branches` to include display names and validate duplicate IDs. The branch count comes from these unique IDs. A missing branch list uses the hourly demand keys.

Use nonnegative safe integers for capacities, counts and unit values. Use positive whole minutes for the outage and forecast periods. Forecast hourly rates may be fractional. Reject negative or nonfinite demand, empty or duplicate IDs, missing or unexpected branch keys, over-allocation and reserves outside capacity. A zero capacity is valid. Invalid data raises `DomainError` with a code and message. A simulated pool supports up to 100,000 rights and 100,000 requests per run to bound memory. The allocator alone accepts larger safe capacities.

## Smart Allocation

`recommend(forecast)` returns a plan. `recommendAllocation(forecast, original)` also returns the original, recommended counts, per-branch differences, normalized weights, reserve, forecast period and explanation. Both use forecast rates exclusively for weighting. The forecast period defaults to 60 minutes, or the outage duration in `compareStrategies`. A common period scales every rate equally, so it cancels out of the proportions.

1. Distributable rights = capacity − reserve. Without an explicit reserve, the planning comparison keeps the original unallocated amount. A standalone recommendation defaults to zero reserve.
2. Weight = branch hourly forecast / sum of hourly forecasts. If all rates are zero, use equal weights.
3. Compute each share as weight × distributable rights. Take the floor. Give remaining rights to the largest fractional remainders, breaking ties by ascending branch ID in code-unit order.
4. Verify that allocated rights plus reserve equal capacity. A scarce pool can give some branches zero rights.

The allocator converts decimal rates to scaled integers and uses BigInt division and remainders for exact ranking. Display weights are numbers. This is a proposal for a new simulation. Live allocations follow the [domain rules](DOMAIN_RULES.md).

## Demand and execution

Observed counts cover the entire outage. To derive a forecast-based scenario, call `forecastRequests(forecast, durationMinutes)` once. It calculates hourly rate × minutes / 60 and rounds to the nearest whole request, with halves rounded up. Holdouts provide independent observed totals. The engine consumes those totals directly.

`generateRequests` creates the stream in sorted branch ID order, then applies Fisher–Yates with a seeded Mulberry32 generator. The seed defaults to zero. Safe integer seeds use their low 32 bits. Request index i starts at zero and receives minute floor(i × duration / total requests). Explicit `requests` override generation. They must match the observed counts exactly, arrive in chronological order and have whole offsets in [0, duration). Equal timestamps retain input order.

`simulate(scenario, allocation)` runs one plan. `compare(scenario, plans)` runs arbitrary plans, including reserve alternatives. `compareStrategies(input)` compares the current plan with the recommendation under the same reserve. It returns both results, the shared request sequence, the recommendation, signed differences and an outcome. Each comparison generates the sequence once. Each plan creates its own rights and uses the shared booking decision with an indexed next right and operation history.

## Metrics and units

| Result field | Calculation |
| --- | --- |
| allocated, reserve | Initial rights assigned to branches and capacity left centrally |
| requests, completed, waitlisted | Incoming requests, confirmed bookings and requests without a right |
| unused | Remaining allocated rights, equal to allocated − completed |
| stranded | min(unused, waitlisted) for interchangeable rights across isolated branches |
| fulfillmentPercent | 100 × completed / requests, null for zero requests |
| utilizationPercent | 100 × branch completions / initial allocation, null for zero allocation |
| processedValueMinor | Completed × unit booking value in Jordanian fils |
| waitlistedValueMinor | Waitlisted × unit value in fils, representing potential future bookings |
| exhaustedBranches, unsatisfiedBranches | Branches at zero rights and branches with at least one waitlist |

The optional `bookingValueMinor` defaults to zero. All monetary calculations use integer fils. One JOD equals 1,000 fils. Format three decimals at the presentation boundary. Preserve the distinction between a waitlist and a lost sale.

`byBranch` reports initial allocation, hourly demand, actual request count, results, utilization, remaining rights, exhaustion minute and final state. A branch starting at zero is exhausted at minute zero. A branch with rights left has a null exhaustion minute.

Differences are recommended minus baseline. Fulfillment uses percentage points. More completions classify as `improved`, fewer as `worse`, and equal totals as `unchanged`. Compare branch differences even when the overall outcome is unchanged.

## Replay

Each `SimulationEvent` has a deterministic ID unique within a comparison, a one-based sequence, minute offset and discriminated payload. Plan IDs use the plan index. Booking requests share the same request IDs across plans. Sequence resolves ties. Process events in emitted order.

The start event carries the initial allocation. Outage start, branch isolation and Island Mode precede the first booking. Each request is followed by confirmation or waitlisting. The result carries the remaining count, change and request ID. A confirmation includes the consumed right ID. A warning fires on reaching 20% of the initial allocation rounded down, with a minimum of one remaining right. Exhaustion fires at zero. Outage end and completion occur at the duration boundary.

Use the [handoff](HANDOFF.md) for callable examples and the [phase report](progress/02-core-engine.md) for measured results.
