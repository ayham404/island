import { expect, it } from 'vitest'
import { DomainError } from '../domain'
import { recommend, recommendAllocation, scenarioPresets } from './index'

const forecast = { capacity: 100, hourlyDemand: { A: 60, B: 30, C: 10 } }

it('explains the forecast weights, reserve and changes from the original', () => {
  const original = { A: 34, B: 33, C: 33 }
  const result = recommendAllocation({ ...forecast, forecastMinutes: 120 }, original)
  expect(result).toMatchObject({
    original, recommended: { A: 60, B: 30, C: 10 }, difference: { A: 26, B: -3, C: -23 },
    reserve: 0, forecastMinutes: 120,
  })
  expect(result.weights.A).toBeCloseTo(0.6)
  expect(result.weights.B).toBeCloseTo(0.3)
  expect(result.weights.C).toBeCloseTo(0.1)
  expect(result.summary).toContain('120 minutes')
})

it('uses exact largest remainders and breaks ties by ID independently of insertion order', () => {
  expect(recommend({ capacity: 2, hourlyDemand: { C: 0.1, A: 0.1, B: 0.1 } })).toEqual({ A: 1, B: 1, C: 0 })
  expect(recommend({ capacity: 10, hourlyDemand: { A: 0.1, B: 0.2, C: 0.3 } })).toEqual({ A: 2, B: 3, C: 5 })
  expect(recommend({ capacity: 1, hourlyDemand: { B: 0.3, A: 0.3, C: 0.1 } })).toEqual({ A: 1, B: 0, C: 0 })
  expect(recommend({ capacity: 7, hourlyDemand: { A: 1e-10, B: 2e-10 } })).toEqual({ A: 2, B: 5 })
})

it('supports zero demand, zero capacity, and a fully reserved pool', () => {
  expect(recommend({ capacity: 4, hourlyDemand: { B: 0, A: 0, C: 0 } })).toEqual({ A: 2, B: 1, C: 1 })
  expect(recommend({ ...forecast, capacity: 0 })).toEqual({ A: 0, B: 0, C: 0 })
  expect(recommend({ ...forecast, reserve: 100 })).toEqual({ A: 0, B: 0, C: 0 })
})

it('retains original reserve unless explicitly changed', () => {
  const original = { A: 30, B: 30, C: 20 }
  expect(recommendAllocation(forecast, original).recommended).toEqual({ A: 48, B: 24, C: 8 })
  expect(recommendAllocation({ ...forecast, reserve: 10 }, original).recommended).toEqual({ A: 54, B: 27, C: 9 })
})

it('ignores actual demand even when the caller supplies an entire scenario', () => {
  const { unexpectedRush, wrongPrediction } = scenarioPresets
  expect(recommend(unexpectedRush.input)).toEqual(recommend(wrongPrediction.input))
  const forecastOnly = {
    ...unexpectedRush.input,
    get observedRequests(): never { throw new Error('Observed demand accessed') },
  }
  expect(recommendAllocation(forecastOnly, forecastOnly.currentAllocation).recommended)
    .toEqual(recommend(wrongPrediction.input))
})

it('keeps finite normalized weights when adding forecast rates would overflow', () => {
  const result = recommendAllocation({
    capacity: 7, hourlyDemand: { A: Number.MAX_VALUE, B: Number.MAX_VALUE, C: Number.MIN_VALUE },
  }, { A: 3, B: 3, C: 1 })
  expect(result.recommended).toEqual({ A: 4, B: 3, C: 0 })
  expect(result.weights).toEqual({ A: 0.5, B: 0.5, C: 0 })
})

it.each([-1, NaN, Infinity, -Infinity])('rejects invalid forecast rate %s', rate => {
  expect(() => recommend({ ...forecast, hourlyDemand: { A: rate } })).toThrow(DomainError)
})

it('rejects duplicate and missing branches, invalid reserves and periods', () => {
  const branch = { id: 'A', name: 'Amman' }
  for (const changes of [
    { branches: [branch, branch] }, { branches: [branch] }, { hourlyDemand: {} },
    { reserve: -1 }, { reserve: 101 }, { reserve: 3.5 }, { forecastMinutes: 0 }, { capacity: 1.5 },
  ]) {
    expect(() => recommend({ ...forecast, ...changes })).toThrow(DomainError)
  }
})
