import { compare, recommend, type Allocation, type PlanResult } from '../../simulation'
import { readinessInput, readinessScenarios } from './scenarios'
import type { StrategyComparison, StrategyResult } from './types'

/*
 * PREVIEW SOURCE. Replace this file with Codex's `compareAllocations` when Phase 06 is on main.
 * Every figure comes from the simulation engine. The robust plan is the best of the coarse
 * plans tested here, which is why `exact` is false.
 */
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

function evaluate(allocation: Allocation, runs: readonly PlanResult[]): StrategyResult {
  const scenarios = runs.map((run, index) => ({
    ...readinessScenarios[index]!, requests: run.requests, confirmed: run.completed, waitlisted: run.waitlisted,
    unused: run.unused, stranded: run.stranded, fulfillment: run.fulfillmentPercent,
  }))
  const shares = scenarios.map(scenario => scenario.fulfillment ?? 0)
  const average = shares.reduce((sum, share) => sum + share, 0) / shares.length
  return { allocation, scenarios, average, score: average, worstCase: Math.min(...shares), explanation: 'Mean share of requests served across the tested scenarios.' }
}

let cached: StrategyComparison | null = null

export function compareReadiness(): StrategyComparison {
  if (cached) return cached
  const { capacity, hourlyDemand, currentAllocation, durationMinutes } = readinessInput
  const plans = [currentAllocation, recommend({ capacity, hourlyDemand, forecastMinutes: durationMinutes }), ...coarsePlans(Object.keys(hourlyDemand), capacity)]
  const byScenario = readinessScenarios.map(({ demand }) => compare({ ...readinessInput, observedRequests: demand }, plans).results)
  const [equal, forecast, ...candidates] = plans.map((plan, index) => evaluate(plan, byScenario.map(runs => runs[index]!)))
  const robust = candidates.reduce((best, next) =>
    next.worstCase! > best.worstCase! || (next.worstCase === best.worstCase && next.average! > best.average!) ? next : best)
  cached = { equal: equal!, forecast: forecast!, robust, exact: false, recommendation: 'Compare the worst case of each plan before choosing.' }
  return cached
}
