import {
  generateSyntheticRights, processBooking, remainingCapacity, verifyConservation, type BookingState, type ResourceRight,
} from '../../domain'
import type { RescueCell, RescueStep, RescueView } from './types'

/*
 * EXPERIMENTAL SIMULATION and PREVIEW SOURCE. Replace this file with an adapter for Codex's
 * `rescueService` when Phase 06 is on main. No device talks to another device.
 * Rights and bookings use the shared domain rules, so capacity is checked at every step.
 */

const resource = { resourceId: 'preview-rescue', capacity: 50 }
const receiver = 'A'
const giver = 'B'
const soldBefore = 20
const waitingBefore = 20

interface Rescue {
  readonly step: RescueStep
  readonly localLink: boolean
  readonly booking: BookingState
  readonly waiting: number
  /** Rights chosen for the transfer, in drawing order. */
  readonly moving: readonly string[]
}

function serve(booking: BookingState, prefix: string, count: number): BookingState {
  let state = booking
  for (let i = 1; i <= count; i++) {
    state = processBooking(state, { eventId: `${prefix}-${i}`, resourceId: resource.resourceId, ownerId: receiver, requestedAt: i }).state
  }
  return state
}

export function createRescue(localLink = true): Rescue {
  const rights = generateSyntheticRights(resource, { [receiver]: soldBefore, [giver]: resource.capacity - soldBefore })
  const booking = serve({ resource, rights, operations: new Map() }, 'before', soldBefore)
  return { step: 'waiting', localLink, booking, waiting: waitingBefore, moving: [] }
}

const givable = ({ booking }: Rescue) => booking.rights.filter(right => right.ownerId === giver && right.state === 'allocated')

/** Choose as many spare rights as there are waiting customers, or as many as exist. */
export function select(rescue: Rescue): Rescue {
  const spare = givable(rescue)
  const count = Math.min(rescue.waiting, spare.length)
  return { ...rescue, step: 'selected', moving: spare.slice(spare.length - count).map(right => right.rightId) }
}

/** Desk B stops selling the chosen rights. Without a link the transfer ends here, unchanged. */
export function reserve(rescue: Rescue): Rescue {
  return rescue.localLink ? { ...rescue, step: 'reserved' } : { ...rescue, step: 'refused', moving: [] }
}

export const send = (rescue: Rescue): Rescue => ({ ...rescue, step: 'sending' })

/** Ownership changes once, on receipt. The new generation retires the old grant. */
export function receive(rescue: Rescue): Rescue {
  const moving = new Set(rescue.moving)
  const rights = rescue.booking.rights.map((right): ResourceRight =>
    moving.has(right.rightId) ? { ...right, ownerId: receiver, generation: right.generation + 1 } as ResourceRight : right)
  return { ...rescue, step: 'received', booking: { ...rescue.booking, rights } }
}

export function serveWaiting(rescue: Rescue): Rescue {
  const count = Math.min(rescue.waiting, remainingCapacity(rescue.booking.rights, receiver))
  return { ...rescue, step: 'served', booking: serve(rescue.booking, 'rescued', count), waiting: rescue.waiting - count }
}

export function toRescueView({ step, localLink, booking, waiting, moving }: Rescue): RescueView {
  const chosen = new Set(moving)
  const original = createRescue().booking.rights.filter(right => right.ownerId === giver)
  const now = new Map(booking.rights.map(right => [right.rightId, right]))
  const counts = verifyConservation(resource, booking.rights)
  const inTransit = step === 'reserved' || step === 'sending' ? moving.length : 0
  const phase = (rightId: string): RescueCell['phase'] => {
    if (!chosen.has(rightId)) return 'free'
    if (now.get(rightId)!.state === 'consumed') return 'used'
    return step === 'selected' || step === 'reserved' || step === 'sending' ? step : 'received'
  }
  return {
    mode: 'simulation', step, localLink, capacity: resource.capacity,
    receiver: {
      name: 'Desk A', soldBefore, waiting, served: waitingBefore - waiting,
      available: remainingCapacity(booking.rights, receiver),
    },
    giver: { name: 'Desk B', available: remainingCapacity(booking.rights, giver) - inTransit },
    cells: original.map(({ rightId }) => ({ rightId, phase: phase(rightId) })),
    capacityCreated: counts.available + counts.allocated + counts.consumed - resource.capacity,
  }
}
