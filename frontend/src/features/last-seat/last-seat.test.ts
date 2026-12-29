import { expect, test, vi } from 'vitest'
import { ask, createPreviewDriver, createRun, decide, disconnect, reconcile, reconnect, toView } from './preview'
import { describeRun, lastSeatStory } from './story'
import type { Desk } from './types'

const other = (desk: Desk): Desk => desk === 'A' ? 'B' : 'A'

test('starts with 31 of 32 seats sold and 6C open for exactly one desk', () => {
  const view = toView(createRun('A'))
  expect(view.seats).toHaveLength(32)
  expect(view.seats.filter(seat => seat.state === 'booked')).toHaveLength(31)
  expect(view.seats.filter(seat => seat.state === 'open').map(seat => seat.label)).toEqual(['6C'])
})

test.each([['A', 'A'], ['A', 'B'], ['B', 'A'], ['B', 'B']] as const)('desk %s holds 6C and desk %s asks first', (owner, first) => {
  let run = disconnect(createRun(owner))
  for (const desk of [first, other(first)]) run = decide(ask(run, desk))
  const view = toView(reconcile(reconnect(run)))
  expect(Object.fromEntries(view.requests.map(({ desk, outcome }) => [desk, outcome]))).toEqual({ [owner]: 'confirmed', [other(owner)]: 'waitlisted' })
  expect(view.report).toEqual({ confirmed: 1, waitlisted: 1, doubleBookings: 0 })
  expect(view.seats.find(seat => seat.label === '6C')?.state).toBe('sold')
})

test('hides the report until the desks have reconnected', () => {
  const story = lastSeatStory('A')
  for (const moment of ['ready', 'cut', 'first-result', 'second-result', 'returning'] as const) expect(story[moment].report).toBeNull()
  expect(story['second-result'].requests.map(({ desk }) => desk)).toEqual(['B', 'A'])
  expect(describeRun(story['second-result'])).toContain('Desk A asked second, but was given 6C')
  expect(describeRun(lastSeatStory('B')['first-result'])).toContain('Desk B asked first, and was given 6C')
})

test('drops a pending decision when the preview is reset', async () => {
  const waits: (() => void)[] = []
  const driver = createPreviewDriver('A', () => new Promise(done => { waits.push(done) }))
  const listener = vi.fn()
  driver.subscribe(listener)
  await driver.request('B')
  expect(driver.getView().requests).toEqual([])
  await driver.disconnect()
  const pending = driver.request('B')
  await driver.reset('B')
  waits.forEach(done => done())
  await pending
  expect(driver.getView()).toMatchObject({ owner: 'B', link: 'connected', requests: [] })
  expect(listener).toHaveBeenCalledTimes(3)
})
