import { ask, createRun, decide, disconnect, reconcile, reconnect, toView } from './preview'
import type { Desk, LastSeatView } from './types'

export const storyMoments = ['ready', 'cut', 'first-asks', 'first-result', 'second-asks', 'second-result', 'returning', 'reconciled'] as const
export type StoryMoment = (typeof storyMoments)[number]
export type Story = Readonly<Record<StoryMoment, LastSeatView>>

/** Desk B always asks first. Only the owner changes, so the audience sees what decides the outcome. */
export function lastSeatStory(owner: Desk): Story {
  const ready = createRun(owner)
  const cut = disconnect(ready)
  const firstAsks = ask(cut, 'B')
  const firstResult = decide(firstAsks)
  const secondAsks = ask(firstResult, 'A')
  const secondResult = decide(secondAsks)
  const returning = reconnect(secondResult)
  const runs = {
    ready, cut, 'first-asks': firstAsks, 'first-result': firstResult,
    'second-asks': secondAsks, 'second-result': secondResult, returning, reconciled: reconcile(returning),
  }
  return Object.fromEntries(storyMoments.map(moment => [moment, toView(runs[moment])])) as unknown as Story
}

/** One plain sentence about what just happened. Works for any run, live or preview. */
export function describeRun({ owner, link, requests, lastSeat, flight, seats }: LastSeatView): string {
  const last = requests.at(-1)
  if (link === 'reconciled') return 'Both desks reported back. Their decisions already agree.'
  if (link === 'synchronizing') return 'The connection is back. Each desk sends what it decided.'
  if (last) {
    const desk = `Desk ${last.desk}`
    const ordinal = last.order === 1 ? 'first' : 'second'
    if (last.outcome === null) return `${desk}’s customer asks ${ordinal}.`
    return last.outcome === 'confirmed'
      ? `${desk} asked ${ordinal}, but was given ${lastSeat} before the outage. It can sell the seat.`.replace('asked first, but', 'asked first, and')
      : `${desk} asked ${ordinal}, but ${lastSeat} was never its seat to sell.`
  }
  if (link === 'offline') return `Both desks stay open. Neither can see what the other is doing.`
  const booked = seats.filter(seat => seat.state === 'booked').length
  return `Flight ${flight.number} to ${flight.to.city}. ${booked} of ${seats.length} seats are sold. Desk ${owner} holds ${lastSeat}.`
}
