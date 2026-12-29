import { describe, expect, test } from 'vitest'
import { scenarioPresets, simulate } from '../../simulation'
import { insightsOf } from './insights'
import { chapterAt, record, stepChapter } from './recorder'
import { reconcile } from './reconcile'

const { input } = scenarioPresets.unexpectedRush
const plan = simulate(input, input.currentAllocation)

describe('simulated recovery', () => {
  test('delivers every decision once and books nothing twice', () => {
    const recovery = reconcile(plan)
    const end = recovery.countsAt(recovery.deliveries)
    expect(end.confirmed).toBe(plan.completed)
    expect(end.waitlisted).toBe(plan.waitlisted)
    expect(end.duplicates).toBeGreaterThan(0)
    expect(recovery.deliveries).toBe(plan.requests + end.duplicates)
    expect(recovery.countsAt(0)).toEqual({ confirmed: 0, waitlisted: 0, duplicates: 0 })
  })

  test('has nothing to deliver after a quiet outage', () => {
    const quiet = scenarioPresets.quietPeriod.input
    const recording = record(quiet, simulate(quiet, quiet.currentAllocation))
    expect(recording.recovery.deliveries).toBe(0)
    recording.playback.skip()
    expect(recording.playback.branch('amman').status).toBe('recovered')
    expect(insightsOf(recording)).toEqual(['No customers arrived during this outage.'])
  })
})

describe('recording', () => {
  test('steps through the incident in order and back again', () => {
    const { chapters, playback } = record(input, plan)
    expect(chapters.map(chapter => chapter.title)).toEqual(expect.arrayContaining(['Connection lost', 'Amman ran out', 'Connection restored', 'Amman synchronized', 'Everything reconciled']))
    const forward: string[] = []
    playback.seekShare(0)
    for (let i = 1; i < chapters.length; i++) {
      playback.seekShare(stepChapter(chapters, playback.getFrame().share, 1).share)
      forward.push(chapters[chapterAt(chapters, playback.getFrame().share)]!.id)
    }
    expect(forward).toEqual(chapters.slice(1).map(chapter => chapter.id))
    expect(playback.getFrame().status).toBe('finished')
    playback.seekShare(stepChapter(chapters, 1, -1).share)
    expect(chapterAt(chapters, playback.getFrame().share)).toBe(chapters.length - 2)
  })

  test('shows each chapter at the moment it names', () => {
    const { chapters, playback, recovery } = record(input, plan)
    const at = (title: string) => playback.seekShare(chapters.find(chapter => chapter.title === title)!.share)
    at('Connection lost')
    expect(playback.branch('amman').link).toBe('connected')
    at('Amman ran out')
    expect(playback.branch('amman')).toMatchObject({ status: 'exhausted', remaining: 0 })
    expect(playback.getFrame().delivered).toBeNull()
    at('Connection restored')
    expect(playback.branch('amman').status).toBe('reconnecting')
    at('Aqaba synchronized')
    expect(playback.getFrame().delivered).toBe(recovery.completeAt.aqaba)
    expect(playback.branch('aqaba').status).toBe('recovered')
    expect(playback.branch('amman').status).toBe('synchronizing')
    at('Everything reconciled')
    expect(playback.branch('amman')).toMatchObject({ status: 'recovered', confirmed: 34, waitlisted: 26 })
  })

  test('states findings from the recorded data', () => {
    const lines = insightsOf(record(input, plan)).join(' ')
    expect(lines).toContain('Amman exhausted its allocation after 33 minutes. 26 customers waited.')
    expect(lines).toContain('26 resources remained unused at other branches.')
  })
})
