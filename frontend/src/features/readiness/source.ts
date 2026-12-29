import { compareAllocations } from '../../simulation/strategies'
import type { StrategyComparison } from '../../types/experience'
import { readinessInput, readinessScenarios } from './scenarios'

let cached: StrategyComparison | null = null

/** Equal, forecast and robust plans, scored by the shared strategy comparison. */
export function compareReadiness(): StrategyComparison {
  const { capacity, hourlyDemand } = readinessInput
  return cached ??= compareAllocations({ capacity, hourlyDemand, scenarios: readinessScenarios })
}
