import { DomainError, validateAllocationPlan } from '../domain'
import { validateCount, validateId } from '../domain/validation'
import type { DemandScenario, ScenarioEvaluation, StrategyComparison, StrategyInput, StrategyResult } from '../types/experience'
import type { Allocation } from '../types/simulation'
import { recommend, validateForecast } from './allocation'

function sum(values: readonly number[]) {
  const total = values.reduce((a, b) => a + b, 0)
  validateCount(total, 'Total')
  return total
}

export function evaluatePlan(allocation: Allocation, scenario: DemandScenario): ScenarioEvaluation {
  const ids = Object.keys(allocation)
  const requests = sum(Object.values(scenario.demand))
  validateAllocationPlan(requests, scenario.demand, ids)
  const assigned = sum(Object.values(allocation))
  validateAllocationPlan(assigned, allocation)
  const confirmed = sum(ids.map(id => Math.min(allocation[id]!, scenario.demand[id]!)))
  const waitlisted = requests - confirmed
  const unused = assigned - confirmed
  return {
    ...scenario, requests, confirmed, waitlisted, unused, stranded: Math.min(unused, waitlisted),
    fulfillment: requests ? confirmed / requests * 100 : null,
  }
}

function summarize(allocation: Allocation, scenarios: readonly DemandScenario[], strategy: string): StrategyResult {
  const results = scenarios.map(scenario => evaluatePlan(allocation, scenario))
  const valid = results.filter(row => row.fulfillment !== null)
  const weighted = valid.filter(row => (row.weight ?? 1) > 0)
  const maxWeight = weighted.reduce((max, row) => Math.max(max, row.weight ?? 1), 0)
  const total = weighted.reduce((value, row) => value + (row.weight ?? 1) / maxWeight, 0)
  const score = total ? Math.min(100, weighted.reduce((value, row) =>
    value + row.fulfillment! * ((row.weight ?? 1) / maxWeight), 0) / total) : null
  const average = valid.length ? valid.reduce((value, row) => value + row.fulfillment!, 0) / valid.length : null
  const worstCase = valid.length ? valid.reduce((min, row) => Math.min(min, row.fulfillment!), 100) : null
  const basis = valid.some(row => row.weight !== undefined) ? 'Weighted mean' : 'Mean'
  return {
    allocation, scenarios: results, score, average, worstCase,
    explanation: `${strategy}. ${basis} fulfillment across ${valid.length} scenarios with demand. ` +
      `${results.length - valid.length} empty scenarios excluded. Zero weights exclude a scenario from the score only.`,
  }
}

// Bound the number of integer compositions and total work before enumerating.
function canEnumerate(extra: number, branches: number, scenarios: number) {
  if (branches > 16) return false
  let combinations = 1
  for (let i = 1; i < branches; i++) {
    combinations *= (extra + i) / i
    if (combinations * branches * scenarios > 2_000_000) return false
  }
  return true
}

export function compareAllocations(input: StrategyInput): StrategyComparison {
  const ids = validateForecast(input)
  const { capacity, scenarios } = input
  const available = capacity - (input.reserve ?? 0)
  const minimums = input.minimums ?? {}
  if (Object.keys(minimums).some(id => !ids.includes(id))) {
    throw new DomainError('invalid-allocation', 'Unknown branch minimum.')
  }
  const base = ids.map(id => minimums[id] ?? 0)
  const extra = validateAllocationPlan(available, Object.fromEntries(ids.map((id, i) => [id, base[i]!])))
  const names = new Set<string>()
  const active = scenarios.flatMap(({ name, demand, weight = 1 }) => {
    validateId(name, 'Scenario name')
    if (names.has(name) || !Number.isFinite(weight) || weight < 0) {
      throw new DomainError('invalid-input', 'Use distinct scenario names and finite nonnegative weights.')
    }
    names.add(name)
    const total = sum(Object.values(demand))
    validateAllocationPlan(total, demand, ids)
    return total ? [{ demand: ids.map(id => demand[id]!), total }] : []
  })
  const plan = (counts: readonly number[]) => Object.fromEntries(ids.map((id, i) => [id, counts[i]!]))
  const distribute = (hourlyDemand: Allocation) => {
    const allocation = recommend({ capacity: extra, hourlyDemand })
    return ids.map((id, i) => base[i]! + allocation[id]!)
  }
  const equal = distribute(plan(ids.map(() => 1)))
  const forecast = distribute(input.hourlyDemand)
  let best = equal
  let worstNumerator = -1n
  let worstDenominator = 1n
  let bestMean = -1
  // Compare worst-case fractions exactly. Prefer the higher unweighted mean on ties.
  function consider(counts: number[]) {
    let numerator = 1n
    let denominator = 1n
    let totalRate = 0
    for (const row of active) {
      let confirmed = 0
      for (let i = 0; i < ids.length; i++) confirmed += Math.min(counts[i]!, row.demand[i]!)
      totalRate += confirmed / row.total
      if (BigInt(confirmed) * denominator < numerator * BigInt(row.total)) {
        numerator = BigInt(confirmed)
        denominator = BigInt(row.total)
      }
    }
    const delta = numerator * worstDenominator - worstNumerator * denominator
    if (delta > 0n || (delta === 0n && totalRate > bestMean)) {
      best = counts.slice()
      worstNumerator = numerator
      worstDenominator = denominator
      bestMean = totalRate
    }
  }
  const exact = active.length > 0 && canEnumerate(extra, ids.length, active.length)
  if (active.length) {
    consider(equal)
    consider(forecast)
    if (exact) {
      const counts = base.slice()
      function enumerate(index: number, left: number) {
        if (index === ids.length - 1) {
          counts[index] = base[index]! + left
          consider(counts)
          return
        }
        for (let i = left; i >= 0; i--) {
          counts[index] = base[index]! + i
          enumerate(index + 1, left - i)
        }
      }
      enumerate(0, extra)
    } else {
      const mean = ids.map((_, i) => active.reduce((total, row) => total + row.demand[i]! / row.total, 0))
      consider(distribute(plan(mean)))
    }
  }
  const a = summarize(plan(equal), scenarios, 'Equal split after minimums')
  const b = summarize(plan(forecast), scenarios, 'Forecast-weighted split after minimums')
  const c = summarize(plan(best), scenarios, exact ? 'Maximum worst-case fulfillment' :
    active.length ? 'Best worst case among equal, forecast and mean demand shares' : 'Equal split with no demand evidence')
  const recommendation = c.worstCase === null ? 'Add a scenario with demand to compare plans.' :
    c.worstCase > b.worstCase! ? `Robust allocation raises the worst case from ${b.worstCase!.toFixed(2)}% to ${c.worstCase.toFixed(2)}%. ` +
    `Mean fulfillment changes from ${b.average!.toFixed(2)}% to ${c.average!.toFixed(2)}%.` :
    'The forecast already matches the best worst case found. Compare mean fulfillment before switching.'
  return { equal: a, forecast: b, robust: c, exact, recommendation }
}
