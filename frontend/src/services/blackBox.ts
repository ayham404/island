import { DomainError, validateAllocationPlan } from '../domain'
import { db, ledger, transaction } from '../offline/database'
import { evaluatePlan } from '../simulation/strategies'
import type { BlackBox, BlackBoxEvent, Counterfactual, IncidentSummary, RecoveryReport } from '../types/experience'
import type { OperationalEvent } from '../types/offline'
import type { Allocation } from '../types/simulation'

interface Recording {
  terminalId: string
  provisioningId: string
  events: readonly OperationalEvent[]
  initialRights: number
  bookingValueMinor: number
}

// Sequence comes from the terminal's durable journal. Never resort by wall clock.
export function buildBlackBox(recording: Recording): BlackBox {
  const { terminalId, provisioningId, initialRights, bookingValueMinor } = recording
  let confirmed = 0
  let waitlisted = 0
  let duplicatesPrevented = 0
  let unused = recording.events.some(event => event.type === 'RESOURCES_ALLOCATED') ? 0 : initialRights
  let genericWaiting = 0
  const outcomes = new Map<string, { confirmed: boolean; generic: boolean }>()
  const summarize = (): IncidentSummary => ({
    confirmed, waitlisted, duplicatesPrevented, unused, stranded: Math.min(unused, genericWaiting),
    estimatedValueMinor: bookingValueMinor > 0 ? confirmed * bookingValueMinor : null,
  })
  const snapshots = [summarize()]
  const events: BlackBoxEvent[] = recording.events.map(event => {
    const { sequence, at, type } = event
    const previous = unused
    if (type === 'RESOURCES_ALLOCATED') {
      unused += event.rightIds.length
    } else if (type === 'BOOKING_CONFIRMED' || type === 'OFFLINE_BOOKING_CONFIRMED') {
      confirmed++
      unused--
      outcomes.set(event.operationId, { confirmed: true, generic: false })
    } else if (type === 'REQUEST_WAITLISTED') {
      waitlisted++
      if (!event.rightId) genericWaiting++
      outcomes.set(event.operationId, { confirmed: false, generic: !event.rightId })
    } else if (type === 'DUPLICATE_RECONCILED') {
      duplicatesPrevented++
    } else if (type === 'OPERATION_REJECTED') {
      const result = outcomes.get(event.operationId)
      if (result?.confirmed) confirmed--
      else if (result) {
        waitlisted--
        if (result.generic) genericWaiting--
      }
      // A rejected consumption is quarantined. It never restores a spendable right.
      outcomes.delete(event.operationId)
    }
    snapshots.push(summarize())
    return {
      id: `${provisioningId}:${sequence}`, terminalId, sequence, at, event,
      receivedAt: 'receivedAt' in event ? event.receivedAt : null,
      change: unused - previous,
    }
  })
  function frame(cursor: number): BlackBox {
    return {
      events, cursor, visible: events.slice(0, cursor), current: snapshots[cursor]!,
      summary: snapshots[events.length]!,
      step(delta) {
        if (!Number.isSafeInteger(delta)) throw new DomainError('invalid-input', 'Use whole playback steps.')
        return frame(Math.max(0, Math.min(events.length, cursor + delta)))
      },
      replay: () => frame(0),
    }
  }
  return frame(events.length)
}

async function load(incidentId?: string): Promise<BlackBox> {
  return transaction('r', async () => {
    const { current, operations } = await ledger()
    const events = await db.timeline.orderBy('sequence').toArray()
    const recording = {
      ...current.identity, events, initialRights: current.assignedRights - current.initialSequence,
      bookingValueMinor: current.bookingValueMinor,
    }
    if (!incidentId) return buildBlackBox(recording)
    const start = events.findIndex(event => event.type === 'CONNECTIVITY_LOST' && event.incidentId === incidentId)
    if (start < 0) throw new DomainError('invalid-input', 'Unknown incident.')
    const ids = new Set(operations.filter(row => row.event.incidentId === incidentId).map(row => row.event.eventId))
    const initialRights = buildBlackBox({ ...recording, events: events.slice(0, start) }).summary.unused
    let inIncident = true
    const selected = events.slice(start).filter((event, index) => {
      if ('operationId' in event) return ids.has(event.operationId)
      if (index && event.type === 'CONNECTIVITY_LOST') inIncident = false
      if (event.type === 'SYNC_COMPLETED' && event.progress.pending === 0) {
        const include = inIncident
        inIncident = false
        return include
      }
      return inIncident
    })
    return buildBlackBox({ ...recording, events: selected, initialRights })
  })
}

// A shared pool has interchangeable rights. The exact order of requests across
// terminals cannot affect its totals, so use the recorded counts per terminal.
export function counterfactual(report: RecoveryReport, alternative: Allocation): Counterfactual {
  const { timeline, terminals, batches } = report
  if (!timeline.length || timeline.some(row => row.event.requestedRightId ||
    row.event.businessEventId !== report.businessEventId || row.event.allocationGeneration !== report.allocationGeneration) ||
    batches.some(batch => batch.receipts.some(receipt => receipt.status === 'rejected' || receipt.status === 'retryable'))) {
    throw new DomainError('invalid-input', 'Replay requires recorded interchangeable requests without unresolved receipts.')
  }
  const allocation = Object.fromEntries(terminals.map(row => [row.terminalId, row.allocated + row.confirmed]))
  const demand = Object.fromEntries(terminals.map(row => [row.terminalId, 0]))
  const recorded = new Set<string>()
  let confirmed = 0
  for (const { terminalId, event } of timeline) {
    if (!Object.hasOwn(demand, terminalId) || recorded.has(event.eventId)) {
      throw new DomainError('invalid-input', 'Invalid terminal or repeated request in the report.')
    }
    recorded.add(event.eventId)
    demand[terminalId] = demand[terminalId]! + 1
    if (event.outcome === 'confirmed') confirmed++
  }
  const capacity = Object.values(allocation).reduce((sum, count) => sum + count, 0)
  const historical = evaluatePlan(allocation, { name: 'Recorded requests', demand })
  if (historical.confirmed !== confirmed || terminals.some(row => row.pending !== 0 ||
    demand[row.terminalId] !== row.confirmed + row.waitlisted ||
    row.confirmed !== Math.min(demand[row.terminalId]!, allocation[row.terminalId]!)) ||
    validateAllocationPlan(capacity, alternative, Object.keys(demand)) !== 0) {
    throw new DomainError('invalid-allocation', 'Replay requires settled terminal counts and the same total allocation.')
  }
  return { mode: 'simulation', historical, alternative: evaluatePlan(alternative, { name: 'Alternative simulation', demand }) }
}

export const blackBoxService = { load, counterfactual, incidents: () => transaction('r', () => db.incidents.toArray()) }
