import { expect, test } from 'vitest'
import { rescueHolds, rescueStory } from './story'

test('moves 20 rights, serves 20 customers and creates no capacity', () => {
  const story = rescueStory(true)
  expect(story.map(view => view.step)).toEqual(['waiting', 'selected', 'reserved', 'sending', 'received', 'served'])
  expect(story[0]).toMatchObject({ receiver: { available: 0, waiting: 20 }, giver: { available: 30 } })
  expect(story.at(-1)).toMatchObject({ receiver: { available: 0, waiting: 0, served: 20 }, giver: { available: 10 } })
  for (const view of story) expect(view.capacityCreated).toBe(0)
  expect(rescueHolds(true)).toHaveLength(story.length - 1)
})

test('never lets both desks count a right that is in transit', () => {
  for (const view of rescueStory(true).filter(({ step }) => step === 'reserved' || step === 'sending')) {
    expect(view.giver.available + view.receiver.available).toBe(10)
    expect(view.cells.filter(cell => cell.phase === view.step)).toHaveLength(20)
  }
})

test('refuses the transfer without a local link and changes nothing', () => {
  const story = rescueStory(false)
  const last = story.at(-1)!
  expect(story.map(view => view.step)).not.toContain('sending')
  expect(last).toMatchObject({ step: 'refused', receiver: { available: 0, waiting: 20, served: 0 }, giver: { available: 30 }, capacityCreated: 0 })
  expect(last.cells.every(cell => cell.phase === 'free')).toBe(true)
  expect(rescueHolds(false)).toHaveLength(story.length - 1)
})
