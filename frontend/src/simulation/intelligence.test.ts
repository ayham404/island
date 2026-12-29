import { expect, it } from 'vitest'
import { scenarioPresets } from './presets'
import { rescueService } from './rescue'
import { compareAllocations } from './strategies'

const { unexpectedRush, wrongPrediction } = scenarioPresets
const sample = {
  ...unexpectedRush.input,
  scenarios: [unexpectedRush, wrongPrediction].map(({ name, input }) => ({ name, demand: input.observedRequests })),
}

it('finds the best worst case against both a good and a bad forecast', () => {
  const result = compareAllocations(sample)
  expect(result.exact).toBe(true)
  expect(result.equal.scenarios.map(row => row.confirmed)).toEqual([74, 83])
  expect(result.forecast.scenarios.map(row => row.confirmed)).toEqual([100, 60])
  expect(result.robust.scenarios.map(row => row.confirmed)).toEqual([80, 80])
  expect(result.robust.worstCase).toBe(80)
  expect(result.robust.score).toBe(80)
  expect(result.forecast.score).toBe(80)
  expect(result.equal.average).toBe(78.5)
  expect(result.forecast.scenarios[1]!.stranded).toBe(40)
  expect(result).toEqual(compareAllocations(sample))
})

it('respects floors, reserves and scenario weights and excludes empty demand', () => {
  const empty = { name: 'Empty', demand: { amman: 0, irbid: 0, aqaba: 0 }, weight: 9 }
  const scenarios = [{ ...sample.scenarios[0]!, weight: 3 }, sample.scenarios[1]!, empty]
  const result = compareAllocations({ ...sample, scenarios })
  expect(result.forecast.score).toBeCloseTo(90)
  expect(result.forecast.worstCase).toBe(60)
  expect(result.forecast.scenarios[2]!.fulfillment).toBeNull()
  expect(compareAllocations({ ...sample, scenarios: [empty] }).robust.score).toBeNull()
  expect(compareAllocations({ ...sample, capacity: 0 }).robust.score).toBe(0)
  const limited = compareAllocations({ ...sample, minimums: { aqaba: 35 }, reserve: 15 })
  for (const plan of [limited.equal, limited.forecast, limited.robust]) {
    expect(plan.allocation.aqaba).toBeGreaterThanOrEqual(35)
    expect(Object.values(plan.allocation).reduce((a, b) => a + b)).toBe(85)
  }
  expect(compareAllocations({ ...sample, capacity: 100_000 }).exact).toBe(false)
  expect(() => compareAllocations({ ...sample, minimums: { extra: 1 } })).toThrow()
  expect(() => compareAllocations({ ...sample, scenarios: [{ ...empty, weight: -1 }] })).toThrow()
  expect(() => compareAllocations({ ...sample, scenarios: [{ ...empty, demand: { amman: -1 } }] })).toThrow()
})

it('matches an independent two-branch search with unequal scenario totals', () => {
  for (let capacity = 0; capacity <= 20; capacity++) {
    const result = compareAllocations({
      capacity, hourlyDemand: { A: 8, B: 2 },
      scenarios: [{ name: 'One', demand: { A: 11, B: 2 } }, { name: 'Two', demand: { A: 1, B: 8 } }],
    })
    const candidates = Array.from({ length: capacity + 1 }, (_, a) =>
      Math.min((Math.min(a, 11) + Math.min(capacity - a, 2)) / 13,
        (Math.min(a, 1) + Math.min(capacity - a, 8)) / 9))
    expect(result.robust.worstCase).toBeCloseTo(Math.max(...candidates) * 100)
    expect(result.robust.allocation.A! + result.robust.allocation.B!).toBe(capacity)
  }
})

it('reserves interrupted transfers, requires connectivity and applies a retry only once', () => {
  const { initialize, transfer, reconcile, setLocalLink, confirmWaiting } = rescueService
  const initial = initialize(30, { A: 0, B: 30 }, { A: 20, B: 30 }, false)
  const request = { id: 't1', from: 'B', to: 'A', count: 20 }
  expect(() => transfer(initial, request)).toThrow()
  const held = transfer(setLocalLink(initial, true), request, true)
  expect(held.transfers[0]!.status).toBe('interrupted')
  expect(confirmWaiting(held, 'A').waiting.A).toBe(20)
  expect(() => reconcile(setLocalLink(held, false), request.id)).toThrow()
  const spent = confirmWaiting(held, 'B')
  expect(spent.waiting.B).toBe(20)
  expect(() => transfer(spent, { ...request, id: 'extra', count: 1 })).toThrow()
  const completed = reconcile(spent, request.id)
  expect(transfer(completed, request)).toBe(completed)
  expect(() => transfer(completed, { ...request, count: 10 })).toThrow()
  const final = confirmWaiting(completed, 'A')
  expect(final.waiting.A).toBe(0)
  expect(final.rights.every(right => right.state === 'consumed')).toBe(true)
  expect(new Set(final.rights.map(right => right.consumedBy)).size).toBe(30)
  expect(() => transfer(final, { ...request, id: 't2' })).toThrow()
  expect(initial.rights.every(right => right.ownerId === 'B')).toBe(true)
})
