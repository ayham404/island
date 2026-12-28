import { expect, it } from 'vitest'
import { DomainError, estimateSurvival } from './index'

const sample = { remainingRights: 12, observedRequests: 6, observationMinutes: 3 }

it('estimates minutes from the observed rate and accepts fractional windows', () => {
  expect(estimateSurvival(sample)).toEqual({ requestsPerMinute: 2, minutes: 6, available: true, reason: null })
  expect(estimateSurvival({ ...sample, observationMinutes: 0.5 }).minutes).toBe(1)
})

it('distinguishes insufficient history from no demand', () => {
  expect(estimateSurvival({ ...sample, minimumSamples: 7 })).toMatchObject({
    available: false, minutes: null, reason: 'insufficient-history', requestsPerMinute: 2,
  })
  expect(estimateSurvival({ ...sample, observedRequests: 0 })).toMatchObject({
    available: false, minutes: null, reason: 'no-demand', requestsPerMinute: 0,
  })
})

it('reports exhaustion immediately even with no observations', () => {
  expect(estimateSurvival({ ...sample, remainingRights: 0, observedRequests: 0 })).toMatchObject({
    available: true, minutes: 0, reason: null,
  })
})

it('retains sub-minute estimates at high rates', () => {
  const result = estimateSurvival({ ...sample, observedRequests: 1_000_000 })
  expect(result.minutes).toBeCloseTo(0.000036, 10)
})

it('rejects invalid inputs and unrepresentable rates', () => {
  for (const changes of [
    { remainingRights: -1 }, { observedRequests: 1.2 }, { observationMinutes: 0 },
    { observationMinutes: NaN }, { observationMinutes: Infinity }, { minimumSamples: -2 },
    { observationMinutes: Number.MIN_VALUE },
  ]) {
    expect(() => estimateSurvival({ ...sample, ...changes })).toThrow(DomainError)
  }
})
