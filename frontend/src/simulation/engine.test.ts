import { describe, expect, it } from 'vitest'
import { DomainError } from '../domain'
import { simulationService } from '../services/simulation'
import { compare, compareStrategies, forecastRequests, generateRequests, scenarioPresets, simulate } from './index'
import type { Scenario, SimulationInput } from './index'

const { unexpectedRush, wrongPrediction, overCapacity, twoTerminals, quietPeriod } = scenarioPresets

describe('Crash Test presets', () => {
  it('The Unexpected Rush improves fulfillment by 26 points', () => {
    const { baseline, recommended, difference, outcome } = simulationService.compareStrategies(unexpectedRush.input)
    expect(baseline).toMatchObject({
      capacity: 100, allocated: 100, reserve: 0, requests: 100, completed: 74, waitlisted: 26,
      unused: 26, stranded: 26, fulfillmentPercent: 74, exhaustedBranches: 1, unsatisfiedBranches: 1,
      byBranch: {
        amman: { completed: 34, waitlisted: 26, unused: 0, utilizationPercent: 100, state: 'exhausted' },
        irbid: { completed: 30, waitlisted: 0, unused: 3, state: 'operating' },
        aqaba: { completed: 10, waitlisted: 0, unused: 23, state: 'operating' },
      },
    })
    expect(recommended).toMatchObject({
      allocation: { amman: 60, irbid: 30, aqaba: 10 }, completed: 100, waitlisted: 0,
      unused: 0, stranded: 0, fulfillmentPercent: 100, exhaustedBranches: 3, unsatisfiedBranches: 0,
    })
    expect(difference).toMatchObject({
      completed: 26, waitlisted: -26, fulfillmentPoints: 26, stranded: -26,
      byBranch: { amman: { completed: 26 }, irbid: { completed: 0 }, aqaba: { completed: 0 } },
    })
    expect(outcome).toBe('improved')
  })

  it('The Wrong Prediction uses the same recommendation and performs worse', () => {
    const result = compareStrategies(wrongPrediction.input)
    expect(result.recommendation).toEqual(compareStrategies(unexpectedRush.input).recommendation)
    expect(result.baseline).toMatchObject({ completed: 83, waitlisted: 17, fulfillmentPercent: 83, stranded: 17 })
    expect(result.recommended).toMatchObject({ completed: 60, waitlisted: 40, fulfillmentPercent: 60, stranded: 40 })
    expect(result.difference).toMatchObject({
      completed: -23, waitlisted: 23, fulfillmentPoints: -23, stranded: 23,
      byBranch: { aqaba: { completed: -23, waitlisted: 23 } },
    })
    expect(result.outcome).toBe('worse')
  })

  it('Over Capacity never confirms more than the pool holds', () => {
    const { baseline, recommended, outcome } = compareStrategies(overCapacity.input)
    expect(baseline).toMatchObject({
      requests: 150, completed: 97, waitlisted: 53, unused: 3, stranded: 3, exhaustedBranches: 2,
    })
    expect(recommended).toMatchObject({
      requests: 150, completed: 100, waitlisted: 50, unused: 0, stranded: 0, exhaustedBranches: 3,
    })
    expect(recommended.allocation).toEqual({ amman: 47, irbid: 33, aqaba: 20 })
    expect(outcome).toBe('improved')
  })

  it('Two Terminals, One Outage uses ten distinct rights exactly once', () => {
    const { baseline, recommended } = compareStrategies(twoTerminals.input)
    expect(baseline.byBranch).toMatchObject({
      A: { completed: 6, waitlisted: 1 }, B: { completed: 4, waitlisted: 3 },
    })
    for (const result of [baseline, recommended]) {
      expect(result).toMatchObject({ requests: 14, completed: 10, waitlisted: 4, unused: 0 })
      const confirmations = result.timeline.filter(event => event.type === 'BOOKING_CONFIRMED')
      expect(new Set(confirmations.map(event => event.rightId)).size).toBe(10)
      expect(new Set(confirmations.map(event => event.requestId)).size).toBe(10)
    }
  })

  it('Quiet Period leaves all rights unused and fulfillment unknown', () => {
    const { baseline, recommended, difference, outcome } = compareStrategies(quietPeriod.input)
    for (const result of [baseline, recommended]) {
      expect(result).toMatchObject({
        requests: 0, completed: 0, waitlisted: 0, unused: 100, stranded: 0, fulfillmentPercent: null,
      })
      expect(result.byBranch.amman).toMatchObject({ utilizationPercent: 0, exhaustionMinute: null })
    }
    expect(difference.fulfillmentPoints).toBeNull()
    expect(outcome).toBe('unchanged')
  })
})

const scenario: SimulationInput = {
  capacity: 7, currentAllocation: { A: 2, B: 3 }, durationMinutes: 30,
  hourlyDemand: { A: 12, B: 2 }, observedRequests: { A: 6, B: 1 }, bookingValueMinor: 1250,
}

describe('metrics and request preparation', () => {
  it('converts hourly forecasts once and uses observed totals without scaling', () => {
    expect(forecastRequests(scenario, 30)).toEqual({ A: 6, B: 1 })
    expect(forecastRequests({ ...scenario, hourlyDemand: { A: 1, B: 3 } }, 30)).toEqual({ A: 1, B: 2 })
    expect(generateRequests({ ...scenario, durationMinutes: 120 })).toHaveLength(7)
    expect(generateRequests(scenario)).toHaveLength(7)
  })

  it('distinguishes reserve, unused rights, and stranded capacity and computes integer fils', () => {
    const { baseline, recommended, difference } = compareStrategies(scenario)
    expect(baseline).toMatchObject({
      allocated: 5, reserve: 2, completed: 3, waitlisted: 4, unused: 2, stranded: 2,
      processedValueMinor: 3750, waitlistedValueMinor: 5000,
    })
    expect(baseline.byBranch.A).toMatchObject({ initialAllocation: 2, hourlyDemand: 12, requests: 6 })
    expect(recommended).toMatchObject({ reserve: 2, completed: 5, processedValueMinor: 6250 })
    expect(difference).toMatchObject({ processedValueMinor: 2500, waitlistedValueMinor: -2500 })
    const extra = simulate({ ...scenario, observedRequests: { A: 3, B: 0 } }, scenario.currentAllocation)
    expect(extra).toMatchObject({ unused: 3, stranded: 1 })
  })

  it('handles zero capacity with requests and zero initial utilization denominators', () => {
    const result = simulate({ ...scenario, capacity: 0 }, { A: 0, B: 0 })
    expect(result).toMatchObject({ completed: 0, waitlisted: 7, fulfillmentPercent: 0, exhaustedBranches: 2 })
    expect(result.byBranch.A).toMatchObject({ utilizationPercent: null, exhaustionMinute: 0 })
  })

  it('preserves the same stream for manual plans, including explicit reserve alternatives', () => {
    const { requests, results } = compare(scenario, [scenario.currentAllocation, { A: 6, B: 1 }, { A: 1, B: 1 }])
    for (const result of results) {
      const incoming = result.timeline.filter(event => event.type === 'BOOKING_REQUESTED')
      expect(incoming.map(({ branchId, minute }) => ({ branchId, minute }))).toEqual(requests)
    }
    expect(results.map(result => result.reserve)).toEqual([2, 0, 5])
    expect(() => compareStrategies({ ...scenario, reserve: 0 })).toThrow(DomainError)
    expect(() => compare(scenario, [])).toThrow(DomainError)
  })

  it('generates identical results for the same seed, independent of object key order', () => {
    const input = { ...scenario, seed: 99 }
    expect(compareStrategies(input)).toEqual(compareStrategies(input))
    expect(generateRequests(input)).toEqual(generateRequests({ ...input, observedRequests: { B: 1, A: 6 } }))
    expect(generateRequests(input)).not.toEqual(generateRequests({ ...input, seed: 100 }))
  })

  it('does not mutate inputs or share their allocation or request objects with the result', () => {
    const input = structuredClone(unexpectedRush.input)
    const before = structuredClone(input)
    const result = compareStrategies(input)
    expect(input).toEqual(before)
    expect(result.baseline.allocation).not.toBe(input.currentAllocation)
    expect(result.recommendation.original).not.toBe(input.currentAllocation)
  })

  it('rejects invalid demand, mismatched IDs, invalid durations, unsafe values and oversized runs', () => {
    const changes: Partial<Scenario>[] = [
      { durationMinutes: 0 }, { durationMinutes: 1.5 }, { seed: NaN }, { seed: 2.5 },
      { bookingValueMinor: -1 }, { bookingValueMinor: 1.2 }, { bookingValueMinor: Number.MAX_SAFE_INTEGER },
      { observedRequests: { A: -1, B: 0 } }, { observedRequests: { A: 3.5, B: 0 } },
      { observedRequests: { A: 1, C: 2 } }, { observedRequests: { A: 1 } },
      { observedRequests: { A: 100_001, B: 0 } }, { capacity: 100_001 },
    ]
    for (const change of changes) {
      expect(() => simulate({ ...scenario, ...change }, scenario.currentAllocation)).toThrow(DomainError)
    }
  })
})

describe('timeline', () => {
  const requests = [
    { branchId: 'B', minute: 0 }, { branchId: 'A', minute: 0 }, { branchId: 'A', minute: 2 },
    { branchId: 'A', minute: 2 }, { branchId: 'A', minute: 2 }, { branchId: 'A', minute: 3 },
    { branchId: 'A', minute: 4 },
  ]

  it('keeps explicit ties and records the warning, final consumption and waitlist in order', () => {
    const { baseline, recommended, requests: stream } = compareStrategies({ ...scenario, requests })
    expect(stream).toEqual(requests)
    expect(stream[0]).not.toBe(requests[0])
    expect(baseline.byBranch.A?.exhaustionMinute).toBe(2)
    expect(baseline.timeline.map(event => event.type).slice(0, 16)).toEqual([
      'SIMULATION_STARTED', 'OUTAGE_STARTED', 'BRANCH_ISOLATED', 'ISLAND_MODE_ACTIVATED',
      'BRANCH_ISOLATED', 'ISLAND_MODE_ACTIVATED', 'BOOKING_REQUESTED', 'BOOKING_CONFIRMED',
      'BOOKING_REQUESTED', 'BOOKING_CONFIRMED', 'RESOURCE_WARNING', 'BOOKING_REQUESTED',
      'BOOKING_CONFIRMED', 'ALLOCATION_EXHAUSTED', 'BOOKING_REQUESTED', 'BOOKING_WAITLISTED',
    ])
    expect(baseline.timeline[12]).toMatchObject({ branchId: 'A', change: -1, remaining: 0, minute: 2 })
    expect(baseline.timeline[15]).toMatchObject({ branchId: 'A', change: 0, remaining: 0, minute: 2 })
    const events = [...baseline.timeline, ...recommended.timeline]
    expect(new Set(events.map(event => event.eventId)).size).toBe(events.length)
    for (const result of [baseline, recommended]) {
      expect(result.timeline.at(-2)).toMatchObject({ type: 'OUTAGE_ENDED', minute: 30 })
      expect(result.timeline.at(-1)).toMatchObject({ type: 'SIMULATION_COMPLETED', minute: 30 })
      expect(result.timeline.map(event => event.sequence)).toEqual(result.timeline.map((_, i) => i + 1))
      const incoming = result.timeline.filter(event => event.type === 'BOOKING_REQUESTED')
      expect(incoming.map(({ branchId, minute }) => ({ branchId, minute }))).toEqual(stream)
    }
  })

  it('rejects out-of-order, out-of-window, unknown and mismatched explicit requests', () => {
    for (const stream of [
      requests.slice(1), [...requests].reverse(), [{ branchId: 'C', minute: 0 }, ...requests.slice(1)],
      [{ branchId: 'A', minute: 0 }, ...requests.slice(1)],
      [...requests.slice(0, -1), { branchId: 'A', minute: 30 }],
    ]) {
      expect(() => generateRequests({ ...scenario, requests: stream })).toThrow(DomainError)
    }
  })
})
