import { expect, test } from 'vitest'
import { simulate } from '../../simulation'
import { readinessInput, readinessScenarios } from './scenarios'
import { compareReadiness } from './source'
import { strategyKeys } from './types'

test('reports what the simulation engine confirms for each plan', () => {
  const comparison = compareReadiness()
  for (const key of strategyKeys) {
    const { allocation, scenarios, average, worstCase } = comparison[key]
    const runs = readinessScenarios.map(({ demand }) => simulate({ ...readinessInput, observedRequests: demand }, allocation))
    expect(scenarios.map(row => [row.confirmed, row.waitlisted])).toEqual(runs.map(run => [run.completed, run.waitlisted]))
    const shares = runs.map(run => run.fulfillmentPercent!)
    expect(worstCase).toBe(Math.min(...shares))
    expect(average).toBeCloseTo(shares.reduce((sum, share) => sum + share, 0) / shares.length)
    expect(Object.values(allocation).reduce((sum, count) => sum + count, 0)).toBe(readinessInput.capacity)
  }
})

test('keeps the case where following the forecast performs worse', () => {
  const { equal, forecast, robust } = compareReadiness()
  expect(forecast.scenarios[0]!.confirmed).toBeGreaterThan(robust.scenarios[0]!.confirmed)
  expect(forecast.worstCase!).toBeLessThan(equal.worstCase!)
  expect(robust.worstCase!).toBeGreaterThan(equal.worstCase!)
})
