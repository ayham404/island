import { expect, test } from 'vitest'
import { actionFor, sceneFromHash, scenes } from './scenes'
import { Sequence, type Timers } from './sequence'

function fakeTimers() {
  let time = 0
  let next: { at: number; run: () => void } | null = null
  const timers: Timers = {
    now: () => time,
    set: (run, ms) => { next = { at: time + ms, run }; return 1 },
    clear: () => { next = null },
  }
  return {
    timers,
    pass(ms: number) {
      const end = time + ms
      while (next && next.at <= end) {
        const due = next
        next = null
        time = due.at
        due.run()
      }
      time = end
    },
  }
}

test('plays each moment for its time and then stays on the last one', () => {
  const clock = fakeTimers()
  const sequence = new Sequence([100, 200], clock.timers)
  sequence.play()
  clock.pass(99)
  expect(sequence.getFrame()).toEqual({ beat: 0, status: 'playing' })
  clock.pass(1)
  expect(sequence.getFrame().beat).toBe(1)
  clock.pass(10_000)
  expect(sequence.getFrame()).toEqual({ beat: 2, status: 'finished' })
})

test('keeps the remaining time across a pause, and replays when finished', () => {
  const clock = fakeTimers()
  const sequence = new Sequence([100], clock.timers)
  sequence.play()
  clock.pass(60)
  sequence.toggle()
  clock.pass(5_000)
  expect(sequence.getFrame()).toEqual({ beat: 0, status: 'paused' })
  sequence.toggle()
  clock.pass(39)
  expect(sequence.getFrame().beat).toBe(0)
  clock.pass(1)
  expect(sequence.getFrame().status).toBe('finished')
  sequence.toggle()
  expect(sequence.getFrame()).toEqual({ beat: 0, status: 'playing' })
})

test('a scene without moments is already finished', () => {
  expect(new Sequence([]).getFrame()).toEqual({ beat: 0, status: 'finished' })
})

test('reads clicker keys and scene addresses', () => {
  expect([' ', 'ArrowRight', 'PageDown', 'PageUp', 'Home', 'P', 'x'].map(actionFor)).toEqual(['next', 'next', 'next', 'previous', 'first', 'toggle', null])
  expect(['', '#1', '#4', '#99', '#x'].map(sceneFromHash)).toEqual([0, 0, 3, 0, 0])
  expect(sceneFromHash(`#${scenes.length}`)).toBe(scenes.length - 1)
})
