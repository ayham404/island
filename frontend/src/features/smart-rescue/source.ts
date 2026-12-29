import { DomainError, remainingCapacity, verifyConservation } from '../../domain'
import { rescueService } from '../../simulation/rescue'
import type { RescueState } from '../../types/experience'
import type { RescueCell, RescueStep, RescueView } from './types'

/*
 * EXPERIMENTAL SIMULATION. Every state comes from `rescueService`. This file only names
 * the steps and translates them for the stage. No device talks to another device.
 */

const resource = { resourceId: 'smart-rescue', capacity: 50 }
const receiver = 'A'
const giver = 'B'
const soldBefore = 20
const waitingBefore = 20
const transferId = 'rescue-1'

interface Rescue {
  readonly step: RescueStep
  readonly state: RescueState
  readonly moving: readonly string[]
}

const heldRights = ({ transfers }: RescueState) => transfers.filter(item => item.status === 'interrupted').flatMap(item => item.rightIds)
const spareRights = ({ rights }: RescueState) => rights.filter(right => right.ownerId === giver && right.state === 'allocated')

/** Desk A sells everything it holds, and more customers keep arriving. */
export function createRescue(localLink = true): Rescue {
  const allocation = { [receiver]: soldBefore, [giver]: resource.capacity - soldBefore }
  const opening = rescueService.initialize(resource.capacity, allocation, { [receiver]: soldBefore + waitingBefore, [giver]: 0 }, localLink)
  return { step: 'waiting', state: rescueService.confirmWaiting(opening, receiver), moving: [] }
}

/** Mark as many spare rights as there are waiting customers. The service takes them in this order. */
export function select(rescue: Rescue): Rescue {
  const { state } = rescue
  return { ...rescue, step: 'selected', moving: spareRights(state).slice(0, state.waiting[receiver]!).map(right => right.rightId) }
}

/** Desk B stops selling the chosen rights. Without a link the service refuses and nothing changes. */
export function reserve({ state, moving }: Rescue): Rescue {
  try {
    const held = rescueService.transfer(state, { id: transferId, from: giver, to: receiver, count: moving.length }, true)
    return { step: 'reserved', state: held, moving: heldRights(held) }
  } catch (cause) {
    if (state.localLink || !(cause instanceof DomainError)) throw cause
    return { step: 'refused', state, moving: [] }
  }
}

export const send = (rescue: Rescue): Rescue => ({ ...rescue, step: 'sending' })

export const receive = (rescue: Rescue): Rescue => ({ ...rescue, step: 'received', state: rescueService.reconcile(rescue.state, transferId) })

export const serveWaiting = (rescue: Rescue, limit?: number): Rescue => ({
  ...rescue, step: 'served', state: rescueService.confirmWaiting(rescue.state, receiver, limit),
})

export function toRescueView({ step, state, moving }: Rescue): RescueView {
  const { rights, localLink } = state
  const chosen = new Set(moving)
  const waiting = state.waiting[receiver]!
  const counts = verifyConservation(resource, rights)
  const phase = (rightId: string, consumed: boolean): RescueCell['phase'] => {
    if (!chosen.has(rightId)) return 'free'
    if (consumed) return 'used'
    return step === 'selected' || step === 'reserved' || step === 'sending' ? step : 'received'
  }
  return {
    mode: 'simulation', step, localLink, capacity: resource.capacity,
    receiver: { name: 'Desk A', soldBefore, waiting, served: waitingBefore - waiting, available: remainingCapacity(rights, receiver) },
    giver: { name: 'Desk B', available: remainingCapacity(rights, giver) - heldRights(state).length },
    // Rights leave from the shore, so the ones that move first are drawn last.
    cells: rights.slice(soldBefore).map(right => ({ rightId: right.rightId, phase: phase(right.rightId, right.state === 'consumed') })).reverse(),
    capacityCreated: counts.available + counts.allocated + counts.consumed - resource.capacity,
  }
}
