import { compare, recommend, scenarioPresets, type Allocation, type PlanResult, type SimulationInput } from '../../simulation'
import type { StrategyComparison, StrategyResult } from './types'

/*
 * Labeled preview until Codex's readiness controller is merged. Every fulfillment figure
 * comes from the simulation engine. The robust plan is only the best of the coarse plans
 * tested here, which is why `exact` is false.
 */

export const readinessInput: SimulationInput = scenarioPresets.unexpectedRush.input

const demands: readonly { readonly name: string; readonly demand: Allocation }[] = [
  { name: 'Forecast is right', demand: scenarioPresets.unexpectedRush.input.observedRequests },
  { name: 'Aqaba surges', demand: scenarioPresets.wrongPrediction.input.observedRequests },
  { name: 'Irbid surges', demand: { amman: 25, irbid: 50, aqaba: 25 } },
]

const step = 10

function coarsePlans(ids: readonly string[], capacity: number): Allocation[] {
  const [id, ...rest] = ids
  if (!id) return []
  if (rest.length === 0) return [{ [id]: capacity }]
  const plans: Allocation[] = []
  for (let rights = 0; rights <= capacity; rights += step) {
    for (const plan of coarsePlans(rest, capacity - rights)) plans.push({ [id]: rights, ...plan })
  }
  return plans
}

function evaluate(allocation: Allocation, runs: readonly PlanResult[], explanation: string): StrategyResult {
  const scenarios = runs.map((run, index) => ({
    ...demands[index]!, requests: run.requests, confirmed: run.completed, waitlisted: run.waitlisted,
    unused: run.unused, stranded: run.stranded, fulfillment: run.fulfillmentPercent,
  }))
  const shares = scenarios.map(scenario => scenario.fulfillment ?? 0)
  const average = shares.reduce((sum, share) => sum + share, 0) / shares.length
  const worstCase = Math.min(...shares)
  // Half average, half worst case. The panel states this rule next to the number.
  return { allocation, scenarios, average, worstCase, score: (average + worstCase) / 2, explanation }
}

let cached: StrategyComparison | null = null

export function previewReadiness(): StrategyComparison {
  if (cached) return cached
  const { capacity, hourlyDemand, currentAllocation, durationMinutes } = readinessInput
  const forecast = recommend({ capacity, hourlyDemand, forecastMinutes: durationMinutes })
  const plans = [currentAllocation, forecast, ...coarsePlans(Object.keys(hourlyDemand), capacity)]
  const byDemand = demands.map(({ demand }) => compare({ ...readinessInput, observedRequests: demand }, plans).results)
  const result = (index: number, explanation: string) =>
    evaluate(plans[index]!, byDemand.map(runs => runs[index]!), explanation)

  const candidates = plans.slice(2).map((_, index) => result(index + 2, 'Never the best on a perfect day, never the worst on a bad one.'))
  const robust = candidates.reduce((best, next) =>
    next.worstCase! > best.worstCase! || (next.worstCase === best.worstCase && next.average! > best.average!) ? next : best)
  cached = {
    equal: result(0, 'Ignores what we know about demand.'),
    forecast: result(1, 'Perfect when the forecast is right, weakest when it is wrong.'),
    robust, exact: false,
    recommendation: 'Use the robust plan unless you trust the forecast.',
  }
  return cached
}
