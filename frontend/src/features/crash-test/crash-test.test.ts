import { describe, expect, it, vi } from 'vitest'
import { DomainError } from '../../domain'
import { simulationService } from '../../services/simulation'
import { compareStrategies, scenarioPresets, type SimulationInput } from '../../simulation'
import type { FrameScheduler } from '../playback/controller'
import { compileTrack } from '../playback/track'
import { tapeMarks } from '../../components/network/tape'
import { draftFromPreset, isModified, parseDraft, parseJod, presetKeys, type Draft } from './draft'
import { largestMiss, narrateComparison, narrateProposal, narrateResult, narrateRunning } from './narrate'
import { outcomeSlots } from './outcomes'
import { CrashTestSession } from './session'

const stillFrames: FrameScheduler = { request: () => 1, cancel() {} }
const session = (service = simulationService) => new CrashTestSession('unexpectedRush', { frames: stillFrames, service })

function withBranch(draft: Draft, id: string, change: Partial<Draft['branches'][number]>): Draft {
  return { ...draft, branches: draft.branches.map(branch => branch.id === id ? { ...branch, ...change } : branch) }
}

describe('scenario draft', () => {
  it.each(presetKeys)('round-trips the %s preset', key => {
    const parsed = parseDraft(draftFromPreset(key))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const { bookingValueMinor, ...input } = parsed.input
    expect(input).toEqual(scenarioPresets[key].input)
    expect(bookingValueMinor).toBe(12_500)
  })

  it('rejects more rights than capacity and says how many to remove', () => {
    const parsed = parseDraft(withBranch(draftFromPreset('unexpectedRush'), 'amman', { allocation: '60' }))
    expect(parsed).toMatchObject({ ok: false, allocated: 126, errors: { allocation: expect.stringContaining('Remove 26') } })
  })

  it('keeps unallocated rights as a reserve', () => {
    expect(parseDraft(withBranch(draftFromPreset('unexpectedRush'), 'amman', { allocation: '30' }))).toMatchObject({ ok: true, reserve: 4 })
  })

  it.each([
    ['', 'allocation'], ['1.5', 'allocation'], ['-1', 'allocation'], ['1e3', 'allocation'],
    ['', 'forecast'], ['-1', 'forecast'], ['abc', 'forecast'], ['Infinity', 'forecast'],
    ['', 'observed'], ['2.5', 'observed'],
  ] as const)('rejects %j as %s', (value, field) => {
    const parsed = parseDraft(withBranch(draftFromPreset('unexpectedRush'), 'irbid', { [field]: value }))
    expect(parsed).toMatchObject({ ok: false, errors: { [`${field}:irbid`]: expect.any(String) } })
  })

  it('enforces the engine limits and a positive duration', () => {
    const draft = draftFromPreset('unexpectedRush')
    expect(parseDraft({ ...draft, capacity: '100001' })).toMatchObject({ ok: false, errors: { capacity: expect.any(String) } })
    expect(parseDraft({ ...draft, duration: '0' })).toMatchObject({ ok: false, errors: { duration: expect.any(String) } })
    expect(parseDraft(withBranch(draft, 'aqaba', { observed: '100001' }))).toMatchObject({ ok: false, errors: { requests: expect.any(String) } })
  })

  it('converts dinars to fils exactly', () => {
    expect(['12.5', '0.001', '1.10', '0'].map(parseJod)).toEqual([12_500, 1, 1100, 0])
    expect(['', '1.2345', '-1', 'x', '.5'].map(parseJod)).toEqual([null, null, null, null, null])
  })

  it('detects edits', () => {
    const draft = draftFromPreset('quietPeriod')
    expect(isModified(draft)).toBe(false)
    expect(isModified({ ...draft, duration: '61' })).toBe(true)
  })
})

describe('session', () => {
  it('walks from the baseline to the comparison with one engine call', () => {
    const compare = vi.fn(simulationService.compareStrategies)
    const test = session({ ...simulationService, compareStrategies: compare })
    const steps = [test.getState().step]
    for (let i = 0; i < 6; i++) {
      test.advance()
      steps.push(test.getState().step)
    }
    expect(steps).toEqual(['configure', 'running', 'bottlenecks', 'proposal', 'replaying', 'replayed', 'compare'])
    expect(compare).toHaveBeenCalledTimes(1)
    const { input, comparison } = test.getState().result!
    expect(comparison).toEqual(compareStrategies(input))
  })

  it('replays the same requests against the recommendation', () => {
    const test = session()
    test.run()
    const { tracks } = test.getState().result!
    for (const id of tracks.baseline.ids) {
      expect(tracks.recommended.branches[id]!.requestIndex).toEqual(tracks.baseline.branches[id]!.requestIndex)
    }
  })

  it('discards results and stops playback when an input changes', () => {
    const test = session()
    test.run()
    const { playback, draft } = test.getState()
    const dispose = vi.spyOn(playback!, 'dispose')
    test.edit({ ...draft, duration: '30' })
    expect(dispose).toHaveBeenCalled()
    expect(test.getState()).toMatchObject({ step: 'configure', result: null, playback: null })
  })

  it('changes scenario during playback without mixing results', () => {
    const test = session()
    test.run()
    const old = test.getState().playback!
    test.selectPreset('twoTerminals')
    old.skip()
    expect(test.getState()).toMatchObject({ step: 'configure', result: null })
    test.run()
    expect(test.getState().result!.comparison.baseline.requests).toBe(14)
  })

  it('returns to the running step when a finished run is rewound', () => {
    const test = session()
    test.run()
    test.skip()
    expect(test.getState().step).toBe('bottlenecks')
    test.getState().playback!.seek(0.3)
    expect(test.getState().step).toBe('running')
  })

  it('refuses invalid input but keeps the last valid network', () => {
    const test = session()
    test.edit({ ...test.getState().draft, capacity: '5' })
    test.run()
    expect(test.getState()).toMatchObject({ step: 'configure', result: null, shown: { capacity: 100 } })
    test.reset()
    expect(test.getState().parsed.ok).toBe(true)
  })

  it('reports engine errors beside the inputs', () => {
    const test = session({ ...simulationService, compareStrategies() { throw new DomainError('invalid-input', 'Total is too large.') } })
    test.run()
    expect(test.getState()).toMatchObject({ step: 'configure', runError: 'Total is too large.' })
  })

  it('cancels a large pending run when the inputs change', () => {
    vi.useFakeTimers()
    try {
      const compare = vi.fn(simulationService.compareStrategies)
      const test = session({ ...simulationService, compareStrategies: compare })
      test.edit({ ...test.getState().draft, capacity: '50000' })
      test.run()
      expect(test.getState().calculating).toBe(true)
      test.selectPreset('quietPeriod')
      vi.runAllTimers()
      expect(compare).not.toHaveBeenCalled()
      expect(test.getState()).toMatchObject({ calculating: false, step: 'configure' })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('narration', () => {
  const run = (key: keyof typeof scenarioPresets) => {
    const input: SimulationInput = scenarioPresets[key].input
    return { input, comparison: compareStrategies(input) }
  }

  it('names the bottleneck and the idle rights', () => {
    const { input, comparison } = run('unexpectedRush')
    expect(narrateResult(input, comparison.baseline).headline).toBe('Amman ran out at minute 33 while 26 rights sat idle elsewhere.')
    expect(narrateComparison({ input, comparison }).headline).toBe('26 more bookings from the same capacity.')
  })

  it('states a loss plainly and names the forecast miss', () => {
    const { input, comparison } = run('wrongPrediction')
    expect(narrateComparison({ input, comparison })).toEqual({
      headline: 'The recommendation cost 23 bookings.',
      detail: 'Aqaba was forecast 10 requests and received 50. A plan is only as good as its forecast.',
    })
    expect(largestMiss(input)).toEqual({ id: 'aqaba', expected: 10, observed: 50 })
  })

  it('does not claim improvement for an unchanged or empty result', () => {
    expect(narrateComparison(run('twoTerminals')).headline).toBe('Both allocations confirm the same number.')
    expect(narrateComparison(run('quietPeriod')).headline).toContain('No demand')
  })

  it.each(presetKeys)('never prints an invalid number for %s', key => {
    const { input, comparison } = run(key)
    const tracks = { baseline: compileTrack(comparison.baseline, 60), recommended: compileTrack(comparison.recommended, 60) }
    const text = JSON.stringify([
      narrateResult(input, comparison.baseline), narrateResult(input, comparison.recommended),
      narrateProposal({ id: 1, input, comparison, tracks }), narrateComparison({ input, comparison }),
      ...tracks.baseline.milestones.map(item => narrateRunning(input, tracks.baseline, item.sequence, false)),
    ])
    expect(text).not.toMatch(/NaN|Infinity|undefined|null/)
  })
})

describe('request marks', () => {
  it('gives each of 100 requests its own slot', () => {
    const { baseline } = compareStrategies(scenarioPresets.unexpectedRush.input)
    const slots = outcomeSlots(compileTrack(baseline, 60))
    expect(slots).toHaveLength(100)
    expect(slots.every(slot => slot.confirmed + slot.waitlisted === 1)).toBe(true)
  })

  it('bins dense streams without losing a request', () => {
    const input = { ...scenarioPresets.unexpectedRush.input, capacity: 3000, currentAllocation: { amman: 1000, irbid: 1000, aqaba: 1000 }, observedRequests: { amman: 3000, irbid: 900, aqaba: 100 } }
    const track = compileTrack(compareStrategies(input).baseline, 60)
    const sum = (items: readonly { confirmed: number; waitlisted: number }[]) => items.reduce((total, item) => total + item.confirmed + item.waitlisted, 0)
    expect(sum(outcomeSlots(track))).toBe(4000)
    expect(tapeMarks(track, 'amman').length).toBeLessThanOrEqual(240)
    expect(sum(tapeMarks(track, 'amman'))).toBe(3000)
  })
})
