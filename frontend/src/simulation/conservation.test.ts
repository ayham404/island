import { expect, it } from 'vitest'
import { compareStrategies } from './index'

it('preserves rights, request totals and replay across 150 reproducible scenarios', () => {
  let state = 2026
  const next = (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor(state / 4294967296 * limit)
  }
  for (let trial = 0; trial < 150; trial++) {
    const capacity = next(121)
    const ids = Array.from({ length: 1 + next(9) }, (_, i) => `branch-${i}`)
    let reserve = capacity
    const currentAllocation = Object.fromEntries(ids.map(id => {
      const count = next(reserve + 1)
      reserve -= count
      return [id, count]
    }))
    const input = {
      capacity, currentAllocation, durationMinutes: 1 + next(360), seed: trial,
      hourlyDemand: Object.fromEntries(ids.map(id => [id, next(50) / 10])),
      observedRequests: Object.fromEntries(ids.map(id => [id, next(30)])),
      bookingValueMinor: next(10000),
    }
    const comparison = compareStrategies(input)
    expect(compareStrategies(input)).toEqual(comparison)
    for (const result of [comparison.baseline, comparison.recommended]) {
      expect(result.reserve).toBe(reserve)
      expect(result.allocated + reserve).toBe(capacity)
      expect(result.completed).toBeLessThanOrEqual(capacity)
      expect(result.completed + result.unused).toBe(result.allocated)
      expect(result.completed + result.waitlisted).toBe(comparison.requests.length)
      expect(result.stranded).toBe(Math.min(result.unused, result.waitlisted))
      expect(result.processedValueMinor + result.waitlistedValueMinor)
        .toBe(result.requests * input.bookingValueMinor)
      const branches = Object.values(result.byBranch)
      expect(branches.reduce((sum, branch) => sum + branch.completed, 0)).toBe(result.completed)
      expect(branches.reduce((sum, branch) => sum + branch.waitlisted, 0)).toBe(result.waitlisted)
      for (const branch of branches) {
        expect(branch.unused).toBeGreaterThanOrEqual(0)
        expect(branch.completed + branch.unused).toBe(branch.initialAllocation)
        expect(branch.completed + branch.waitlisted).toBe(branch.requests)
      }
      const confirmed = result.timeline.filter(event => event.type === 'BOOKING_CONFIRMED')
      expect(new Set(confirmed.map(event => event.rightId)).size).toBe(result.completed)
      expect(result.timeline.every((event, i, events) => i === 0 || event.minute >= events[i - 1]!.minute))
        .toBe(true)
    }
  }
})
