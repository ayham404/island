import { decideBooking, estimateSurvival } from '../domain'
import type { ResourceRight, TerminalSnapshot } from '../types/domain'
import type { Availability, BookingInput, BookingResult, OutboxEntry } from '../types/offline'
import { db, ledger, log, now, requireActive, transaction, type LocalRight } from './database'
import { isId, TerminalError } from './validation'

type Ledger = Awaited<ReturnType<typeof ledger>>

function available(right: LocalRight) {
  return right.grantId !== null && !right.booked && !right.consumedBy
}

function result(data: Ledger, row: OutboxEntry): BookingResult {
  const { event, status, receipt } = row
  const requestedResourceId = event.requestedRightId ?? null
  const labelId = event.rightId ?? requestedResourceId
  return {
    ...row, bookingId: event.eventId, operationId: event.eventId,
    terminalId: data.current.identity.terminalId, requestedResourceId, resourceId: event.rightId,
    resourceLabel: labelId ? data.byId.get(labelId)!.label : null, recordedAt: event.occurredAt,
    rejectionReason: status === 'rejected' && receipt?.status === 'rejected' ? receipt.reason : null,
  }
}

export async function recordBooking(input: BookingInput): Promise<BookingResult> {
  const operationId = input.operationId ?? crypto.randomUUID()
  const requested = input.requestedResourceId ?? null
  const passenger = input.passengerDisplayName?.trim() || null
  if (!isId(operationId) || (requested !== null && !isId(requested)) ||
      (passenger && (passenger.length > 80 || [...passenger].some(char => char.charCodeAt(0) < 32)))) {
    throw new TerminalError('invalid-request', 'Invalid operation ID, resource ID or display name.')
  }

  return transaction('rw', async () => {
    const data = await ledger()
    const { current, byId, rights, operations } = data
    requireActive(current)
    if (input.businessEventId !== current.businessEventId) {
      throw new TerminalError('invalid-generation', 'The requested business event is not active.')
    }
    if (requested && !byId.has(requested)) {
      throw new TerminalError('invalid-request', 'Unknown resource for this event.')
    }
    const existing = operations.find(row => row.event.eventId === operationId)
    if (existing) {
      if (existing.event.requestedRightId !== requested || existing.passengerDisplayName !== passenger) {
        throw new TerminalError('operation-conflict', 'This operation ID already identifies a different booking.')
      }
      return result(data, existing)
    }
    // Dexie returns primary keys in order. A specific request never falls back to a different right.
    const selected = requested ? byId.get(requested) : rights.find(available)
    const ownerId = current.identity.terminalId
    const resourceId = current.businessEventId
    const occurredAt = now()
    const candidate: ResourceRight | undefined = selected && available(selected) ? {
      state: 'allocated', resourceId, rightId: selected.rightId, ownerId,
      generation: current.allocationGeneration, consumedBy: null,
    } : undefined
    const { operation, spent } = decideBooking({
      eventId: operationId, resourceId, ownerId, requestedAt: occurredAt,
    }, candidate)
    current.lastSequence++
    const row: OutboxEntry = {
      event: {
        eventId: operationId, businessEventId: resourceId, allocationGeneration: current.allocationGeneration,
        sequence: current.lastSequence, occurredAt, payloadVersion: 1, requestedRightId: requested,
        incidentId: current.activeIncident,
        ...(operation.outcome === 'confirmed'
          ? { outcome: 'confirmed', rightId: operation.rightId }
          : { outcome: 'waitlisted', rightId: null }),
      },
      passengerDisplayName: passenger, offline: current.activeIncident !== null,
      status: 'pending', receipt: null, receivedAt: null, batchId: null,
    }
    if (spent) await db.rights.update(spent.rightId, { consumedBy: operationId })
    await db.operations.add(row)
    await db.profiles.put(current)
    await log({ type: 'BOOKING_REQUESTED', at: occurredAt, operationId, rightId: requested })
    await log({
      type: !spent ? 'REQUEST_WAITLISTED' : row.offline ? 'OFFLINE_BOOKING_CONFIRMED' : 'BOOKING_CONFIRMED',
      at: occurredAt, operationId, rightId: spent?.rightId ?? requested,
    })
    if (spent && rights.filter(available).length === 1) {
      await log({ type: 'RESOURCE_EXHAUSTED', at: occurredAt, operationId, rightId: spent.rightId })
    }
    return result(data, row)
  })
}

export async function availability(assignedOnly: boolean): Promise<Availability[]> {
  return transaction('r', async () => {
    const { current, rights, operations } = await ledger()
    const waitlists = new Map<string, number>()
    for (const { event } of operations) {
      if (event.outcome === 'waitlisted' && event.requestedRightId) {
        const id = event.requestedRightId
        waitlists.set(id, (waitlists.get(id) ?? 0) + 1)
      }
    }
    return rights.filter(right => !assignedOnly || right.grantId).map(right => ({
      rightId: right.rightId, label: right.label, waitlistedRequests: waitlists.get(right.rightId) ?? 0,
      state: right.booked ? 'BOOKED' : right.consumedBy ? 'LOCAL_CONSUMED'
        : right.grantId ? 'LOCAL_AVAILABLE' : 'REMOTE_UNKNOWN',
      locallyConfirmable: !current.blocked && available(right),
    }))
  })
}

export async function bookings(filter: 'all' | 'pending' | 'waitlisted', limit?: number) {
  return transaction('r', async () => {
    const data = await ledger()
    const rows = data.operations.filter(row => filter === 'all' ||
      (filter === 'pending' ? row.status === 'pending' : row.event.outcome === 'waitlisted'))
    if (filter !== 'pending') rows.reverse()
    return rows.slice(0, limit).map(row => result(data, row))
  })
}

export async function bookingById(id: string) {
  return transaction('r', async () => {
    const data = await ledger()
    const row = data.operations.find(row => row.event.eventId === id)
    return row ? result(data, row) : null
  })
}

function survival(data: Ledger, observationMinutes = 15, minimumSamples = 3) {
  const end = Date.now()
  const start = end - observationMinutes * 60_000
  const observedRequests = data.operations.filter(row => {
    const time = Date.parse(row.event.occurredAt)
    return time >= start && time <= end
  }).length
  return estimateSurvival({
    remainingRights: data.rights.filter(available).length, observedRequests, observationMinutes, minimumSamples,
  })
}

export async function estimate(observationMinutes?: number, minimumSamples?: number) {
  return transaction('r', async () => survival(await ledger(), observationMinutes, minimumSamples))
}

export async function snapshot(): Promise<TerminalSnapshot> {
  return transaction('r', async () => {
    const data = await ledger()
    return {
      identity: data.current.identity, assignedRights: data.current.assignedRights,
      remainingRights: data.rights.filter(available).length,
      pendingCount: data.operations.filter(row => row.status === 'pending').length,
      recent: data.operations.slice(-20).reverse().map(row => result(data, row)),
      estimatedMinutesRemaining: survival(data).minutes,
    }
  })
}
