import { describe, expect, it } from 'vitest'
import { compareStrategies, scenarioPresets, type SimulationInput } from '../../simulation'
import { Playback, playbackSpeeds, type FrameScheduler } from './controller'
import { branchFrame, compileTrack, serverFrame, totalsFrame } from './track'

const runs = Object.entries(scenarioPresets).flatMap(([name, preset]) => {
  const input: SimulationInput = preset.input
  const { baseline, recommended } = compareStrategies(input)
  return [
    { name: `${name} baseline`, plan: baseline, duration: input.durationMinutes },
    { name: `${name} recommended`, plan: recommended, duration: input.durationMinutes },
  ]
})

/** Frames run only when the test advances them. */
function manualFrames() {
  let pending: ((time: number) => void) | null = null
  let time = 0
  const frames: FrameScheduler = {
    request(callback) { pending = callback; return 1 },
    cancel() { pending = null },
  }
  return {
    frames,
    get waiting() { return pending !== null },
    advance(ms: number, step = 20) {
      for (const end = time + ms; time < end;) {
        time += step
        const callback = pending
        pending = null
        callback?.(time)
      }
    },
  }
}

const rush = compareStrategies(scenarioPresets.unexpectedRush.input)
const rushTrack = compileTrack(rush.baseline, 60)

describe('event track', () => {
  it.each(runs)('matches every engine event for $name', ({ plan, duration }) => {
    const track = compileTrack(plan, duration)
    for (const event of plan.timeline) {
      if (!('remaining' in event)) continue
      // A request event reports the balance before its own decision.
      expect(branchFrame(track, event.branchId, event.sequence).remaining).toBe(event.remaining)
    }
    const totals = totalsFrame(track, track.lastSequence)
    expect(totals).toMatchObject({ requests: plan.requests, confirmed: plan.completed, waitlisted: plan.waitlisted, remaining: plan.unused })
    expect(totals.fulfillmentPercent).toBe(plan.fulfillmentPercent)
    for (const [id, result] of Object.entries(plan.byBranch)) {
      expect(branchFrame(track, id, track.lastSequence)).toMatchObject({ confirmed: result.completed, waitlisted: result.waitlisted })
    }
  })

  it('follows isolation and exhaustion through the timeline', () => {
    const exhausted = rushTrack.milestones.find(item => item.type === 'ALLOCATION_EXHAUSTED')!
    expect(exhausted).toMatchObject({ branchId: 'amman', minute: rush.baseline.byBranch.amman!.exhaustionMinute })
    expect(branchFrame(rushTrack, 'amman', 1).status).toBe('connected')
    expect(branchFrame(rushTrack, 'amman', rushTrack.introEnd).status).toBe('isolated')
    expect(branchFrame(rushTrack, 'amman', exhausted.sequence - 1).status).toBe('warning')
    expect(branchFrame(rushTrack, 'amman', exhausted.sequence).status).toBe('exhausted')
    expect(branchFrame(rushTrack, 'amman', rushTrack.lastSequence).link).toBe('connected')
  })

  it('never exposes local activity in the server view of an isolated branch', () => {
    const local = branchFrame(rushTrack, 'amman', rushTrack.outageEnd - 1)
    expect(local).toMatchObject({ status: 'exhausted', confirmed: 34, waitlisted: 26, remaining: 0 })
    expect(serverFrame(local)).toMatchObject({ status: 'stale', confirmed: 0, waitlisted: 0, remaining: 34 })
  })
})

describe('playback', () => {
  it('plays the default scenario in 8 to 15 seconds and holds the outage', () => {
    const clock = manualFrames()
    const playback = new Playback(rushTrack, { frames: clock.frames, holdOutage: true })
    expect(playback.durationMs).toBeGreaterThanOrEqual(8000)
    expect(playback.durationMs).toBeLessThanOrEqual(15_000)
    playback.play()
    clock.advance(playback.durationMs + 100)
    expect(playback.getFrame()).toMatchObject({ status: 'finished', progress: 1, minute: 60, cursor: rushTrack.outageEnd - 1 })
    expect(playback.branch('amman').link).toBe('isolated')
    expect(clock.waiting).toBe(false)
  })

  it('pauses, resumes and restarts without losing its place', () => {
    const clock = manualFrames()
    const playback = new Playback(rushTrack, { frames: clock.frames })
    playback.play()
    clock.advance(5000)
    playback.pause()
    const paused = playback.getFrame()
    expect(paused.status).toBe('paused')
    clock.advance(4000)
    expect(playback.getFrame()).toBe(paused)
    playback.toggle()
    clock.advance(1000)
    expect(playback.getFrame().cursor).toBeGreaterThan(paused.cursor)
    playback.restart()
    expect(playback.getFrame()).toMatchObject({ status: 'playing', cursor: 1, progress: 0 })
  })

  it.each(playbackSpeeds)('reaches the same result at %sx', speed => {
    const clock = manualFrames()
    const playback = new Playback(rushTrack, { frames: clock.frames, speed })
    playback.play()
    clock.advance(playback.durationMs / speed + 200)
    expect(playback.getFrame().status).toBe('finished')
    expect(playback.totals()).toMatchObject({ confirmed: 74, waitlisted: 26 })
  })

  it('seeks both ways and skips', () => {
    const playback = new Playback(rushTrack, { frames: manualFrames().frames })
    playback.seek(0.9)
    const late = playback.totals().requests
    expect(late).toBe(90)
    playback.seek(0.2)
    expect(playback.totals().requests).toBe(20)
    playback.skip()
    expect(playback.totals().requests).toBe(100)
  })

  it('stops its frame loop when disposed, even from inside a listener', () => {
    const clock = manualFrames()
    const playback = new Playback(rushTrack, { frames: clock.frames })
    let updates = 0
    playback.subscribe(() => { if (++updates === 3) playback.dispose() })
    playback.play()
    clock.advance(2000)
    expect(updates).toBe(3)
    expect(clock.waiting).toBe(false)
  })

  it('keeps branch snapshots stable while nothing changes', () => {
    const playback = new Playback(rushTrack, { frames: manualFrames().frames })
    playback.seek(0.5)
    const before = playback.branch('aqaba')
    expect(playback.branch('aqaba')).toBe(before)
  })
})
