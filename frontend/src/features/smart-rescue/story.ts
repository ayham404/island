import { createRescue, receive, reserve, select, send, serveWaiting, toRescueView } from './source'
import type { RescueView } from './types'

/** Every moment of one rescue. Without a local link it stops at the refusal. */
export function rescueStory(localLink: boolean, progressive = false): readonly RescueView[] {
  const waiting = createRescue(localLink)
  const selected = select(waiting)
  const reserved = reserve(selected)
  if (reserved.step === 'refused') return [waiting, selected, reserved].map(toRescueView)
  const sending = send(reserved)
  const received = receive(sending)
  const stages = [waiting, selected, reserved, sending, received]
  if (progressive) {
    for (let index = 1; index <= received.moving.length; index++) stages.push(serveWaiting(received, index))
  } else stages.push(serveWaiting(received))
  return stages.map(toRescueView)
}

/** How long each moment holds. A full rescue takes about ten seconds. */
export function rescueHolds(localLink: boolean): readonly number[] {
  return localLink ? [600, 1500, 1500, 3300, 1200] : [600, 1700]
}

export const crossing = { flightMs: 1200, staggerMs: 95 } as const

export function describeRescue({ step, receiver, giver, cells }: RescueView): { readonly headline: string; readonly detail: string } {
  const moving = cells.filter(cell => cell.phase !== 'free').length
  switch (step) {
    case 'waiting': return { headline: 'What if an entire branch runs out?', detail: `${receiver.name} has ${receiver.waiting} customers waiting. ${giver.name} has ${giver.available} seats to spare.` }
    case 'selected': return { headline: 'Smart Rescue', detail: `Find ${moving} seats that ${giver.name} can spare.` }
    case 'reserved': return { headline: 'Smart Rescue', detail: `${giver.name} locks them. It can no longer sell these seats.` }
    case 'sending': return { headline: 'Smart Rescue', detail: 'They cross the local link. No internet needed.' }
    case 'received': return { headline: 'Smart Rescue', detail: `${receiver.name} confirms receipt. The seats now belong to it alone.` }
    case 'served': return { headline: `${receiver.served} more customers served.`, detail: `Moved, never copied. ${giver.name} keeps ${giver.available}.` }
    case 'refused': return { headline: 'No link, no transfer.', detail: `${giver.name} cannot confirm a handover, so nothing moves. Guessing could sell one seat twice.` }
  }
}
