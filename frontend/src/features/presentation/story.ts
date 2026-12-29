import { simulationService } from '../../services/simulation'
import { reconcile } from '../black-box/reconcile'
import { readinessInput } from '../readiness/scenarios'
import { compareReadiness } from '../readiness/source'
import { rescueStory } from '../smart-rescue/story'

/** Timings are in milliseconds. Only the presenter advances beyond the last beat. */
export const storyScenes = [
  { id: 'opening', title: 'One seat. Two customers.', holds: [], seconds: 5, short: 4 },
  { id: 'dilemma', title: 'Internet disconnected.', holds: [850, 1400], seconds: 7, short: 5 },
  { id: 'permission', title: 'What if we could keep booking safely?', holds: [1400, 1700], seconds: 7, short: 5 },
  { id: 'decision', title: 'Who gets seat 6C?', holds: [900, 1650, 900, 1450, 550, 550], seconds: 9, short: 7 },
  { id: 'event', title: 'Now imagine an entire event.', holds: [1200, 1350, 1150], seconds: 6, short: 0 },
  { id: 'queue', title: 'Why are customers waiting while tickets are available?', holds: [], seconds: 7, short: 4 },
  { id: 'transfer', title: 'Smart Rescue', holds: [650, 1250, 1200, 3300, 1150, ...Array<number>(19).fill(120)], seconds: 13, short: 11 },
  { id: 'test', title: 'What if we could prepare before the outage?', holds: [750, 750, 800, 1450, ...Array<number>(19).fill(175)], seconds: 12, short: 9 },
  { id: 'better', title: 'Same tickets. Better preparation.', holds: [1300, 1300, ...Array<number>(19).fill(135)], seconds: 9, short: 7 },
  { id: 'forecast', title: 'But what if our prediction is wrong?', holds: [1800, 2100], seconds: 10, short: 7 },
  { id: 'return', title: 'Connection restored.', holds: [800, ...Array<number>(9).fill(290), 1200, 900], seconds: 9, short: 0 },
  { id: 'business', title: 'Who needs ISLAND?', holds: [1600], seconds: 8, short: 0 },
  { id: 'closing', title: 'The connection dropped. The booking didn’t.', holds: [2500], seconds: 8, short: 6 },
] as const

export type StoryScene = typeof storyScenes[number]
export const shortScenes = storyScenes.filter(scene => scene.short > 0)

export const crash = simulationService.compareStrategies(readinessInput)
export const strategies = compareReadiness()
export const recovery = reconcile(crash.baseline, 1)
export const rescue = rescueStory(true, true)
export const refused = rescueStory(false).at(-1)!

/** Each frame is a prefix of the exact requests that produced the plan. */
function bookingFrames(plan: typeof crash.baseline) {
  const frames = []
  const totals = Object.fromEntries(Object.keys(plan.byBranch).map(id => [id, { served: 0, waiting: 0 }]))
  let count = 0
  for (const event of plan.timeline) {
    if (event.type !== 'BOOKING_CONFIRMED' && event.type !== 'BOOKING_WAITLISTED') continue
    const branch = totals[event.branchId]!
    if (event.type === 'BOOKING_CONFIRMED') branch.served++
    else branch.waiting++
    if (++count % 5 === 0 || count === plan.requests) frames.push(structuredClone(totals))
  }
  return frames
}

export const baselineFrames = bookingFrames(crash.baseline)
export const betterFrames = bookingFrames(crash.recommended)

export const deliveryFrames = Array.from({ length: 11 }, (_, i) =>
  recovery.countsAt(Math.floor(i * recovery.deliveries / 10)))
