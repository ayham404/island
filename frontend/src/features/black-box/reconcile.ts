import { generateSyntheticRights, processBooking, type BookingState } from '../../domain'
import type { PlanResult, SimulationEvent } from '../../simulation'

type Decision = Extract<SimulationEvent, { type: 'BOOKING_CONFIRMED' | 'BOOKING_WAITLISTED' }>

export interface RecoveryCounts {
  readonly confirmed: number
  readonly waitlisted: number
  readonly duplicates: number
}

/** A simulated recovery: every local decision delivered to a separate central ledger. */
export interface Reconciliation {
  readonly deliveries: number
  readonly completeAt: Readonly<Record<string, number>>
  /** What the ledger holds after `delivered` deliveries. */
  countsAt(delivered: number): RecoveryCounts
}

const batchSize = 6

/**
 * Branches report in turns. One batch loses its acknowledgement and is sent twice.
 * The shared booking rule recognizes the repeated operation IDs, so nothing is booked again.
 */
export function reconcile(plan: PlanResult, replayCount = batchSize): Reconciliation {
  const queues = new Map(Object.keys(plan.byBranch).map(id => [id, [] as Decision[]]))
  for (const event of plan.timeline) {
    if (event.type === 'BOOKING_CONFIRMED' || event.type === 'BOOKING_WAITLISTED') queues.get(event.branchId)!.push(event)
  }
  const stream: Decision[] = []
  let resent = false
  for (let round = 0; [...queues.values()].some(queue => queue.length > round * batchSize); round++) {
    for (const queue of queues.values()) {
      const batch = queue.slice(round * batchSize, (round + 1) * batchSize)
      stream.push(...batch)
      if (!resent && round === 1 && batch.length > 0) {
        stream.push(...batch.slice(0, replayCount))
        resent = true
      }
    }
  }

  const resource = { resourceId: 'preview-recovery', capacity: plan.capacity }
  let ledger: BookingState = { resource, rights: generateSyntheticRights(resource, plan.allocation), operations: new Map() }
  const counts: RecoveryCounts[] = [{ confirmed: 0, waitlisted: 0, duplicates: 0 }]
  const completeAt: Record<string, number> = Object.fromEntries([...queues.keys()].map(id => [id, 0]))
  for (const [index, { requestId, branchId, minute }] of stream.entries()) {
    const { state, operation, duplicate } = processBooking(ledger, {
      eventId: requestId, ownerId: branchId, resourceId: resource.resourceId, requestedAt: minute,
    })
    ledger = state
    const last = counts.at(-1)!
    counts.push({
      confirmed: last.confirmed + Number(!duplicate && operation.outcome === 'confirmed'),
      waitlisted: last.waitlisted + Number(!duplicate && operation.outcome === 'waitlisted'),
      duplicates: last.duplicates + Number(duplicate),
    })
    completeAt[branchId] = index + 1
  }
  return {
    deliveries: stream.length, completeAt,
    countsAt: delivered => counts[Math.min(stream.length, Math.max(0, delivered))]!,
  }
}
