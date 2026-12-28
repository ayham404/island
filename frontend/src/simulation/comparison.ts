import { DomainError } from '../domain/validation'
import type {
  MetricDifference, OperationalMetrics, ScenarioComparison, SimulationInput,
} from '../types/simulation'
import { recommendAllocation } from './allocation'
import { compare } from './engine'

function difference(before: OperationalMetrics, after: OperationalMetrics): MetricDifference {
  return {
    completed: after.completed - before.completed,
    waitlisted: after.waitlisted - before.waitlisted,
    unused: after.unused - before.unused,
    fulfillmentPoints: before.requests === 0 ? null : (after.completed - before.completed) * 100 / before.requests,
    processedValueMinor: after.processedValueMinor - before.processedValueMinor,
    waitlistedValueMinor: after.waitlistedValueMinor - before.waitlistedValueMinor,
  }
}

export function compareStrategies(input: SimulationInput): ScenarioComparison {
  const { capacity, hourlyDemand, branches, reserve, forecastMinutes, currentAllocation } = input
  const recommendation = recommendAllocation({
    capacity, hourlyDemand,
    ...(branches && { branches }),
    ...(reserve !== undefined && { reserve }),
    forecastMinutes: forecastMinutes ?? input.durationMinutes,
  }, currentAllocation)
  const { requests, results } = compare(input, [currentAllocation, recommendation.recommended])
  const baseline = results[0]!
  const recommended = results[1]!
  if (baseline.reserve !== recommended.reserve) {
    throw new DomainError('invalid-allocation', 'Use compare with explicit plans to vary the reserve.')
  }
  const delta = difference(baseline, recommended)
  const byBranch = Object.fromEntries(Object.keys(baseline.byBranch).map(id => [
    id, difference(baseline.byBranch[id]!, recommended.byBranch[id]!),
  ]))
  return {
    requests, baseline, recommended, recommendation,
    difference: { ...delta, stranded: recommended.stranded - baseline.stranded, byBranch },
    outcome: delta.completed > 0 ? 'improved' : delta.completed < 0 ? 'worse' : 'unchanged',
  }
}
