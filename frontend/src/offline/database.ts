import Dexie, { type Table } from 'dexie'
import type { EventScope, IncidentTiming, TerminalIdentity } from '../types/domain'
import type {
  Flight, InventoryItem, OperationalEvent, OutboxEntry, PendingEvent, SyncProgress, TimelineData,
} from '../types/offline'
import { isId, isTimestamp, TerminalError } from './validation'

export const databaseName = 'island-terminal'
export const enrollmentMarker = 'island-terminal-enrollment'
export const now = () => new Date().toISOString()

export interface Profile extends EventScope {
  readonly id: 'terminal'
  readonly identity: TerminalIdentity
  readonly credential: string
  readonly provisionedAt: string
  readonly activatedAt: string
  readonly bookingValueMinor: number
  readonly flight: Flight | null
  readonly grantIds: readonly string[]
  readonly inventoryCount: number
  readonly assignedRights: number
  readonly initialSequence: number
  lastSequence: number
  lastSuccessfulContact: string
  activeIncident: string | null
  error: string | null
  blocked: 'RECOVERY_REQUIRED' | 'INVALID_GENERATION' | null
  progress: SyncProgress
}

export interface LocalRight extends InventoryItem {
  readonly grantId: string | null
  readonly consumedBy: string | null
}

export interface Incident extends IncidentTiming {
  readonly reported: boolean
}

export class TerminalDatabase extends Dexie {
  profiles!: Table<Profile, string>
  rights!: Table<LocalRight, string>
  operations!: Table<OutboxEntry, string>
  timeline!: Table<OperationalEvent, number, PendingEvent>
  incidents!: Table<Incident, string>

  constructor() {
    super(databaseName)
    this.version(1).stores({
      profiles: 'id',
      rights: 'rightId',
      operations: 'event.eventId, &event.sequence, [status+event.sequence], event.outcome',
      timeline: '++sequence',
      incidents: 'incidentId',
    })
  }
}

export const db = new TerminalDatabase()

export function transaction<T>(mode: 'r' | 'rw', task: () => Promise<T>): Promise<T> {
  return db.transaction(mode, db.tables, task)
}

export function emptyProgress(pending = 0): SyncProgress {
  return { attempted: 0, accepted: 0, duplicate: 0, rejected: 0, retryable: 0, pending }
}

export async function log(event: TimelineData & { at?: string }): Promise<void> {
  await db.timeline.add({ ...event, at: event.at ?? now() })
}

export async function profile(): Promise<Profile> {
  const value = await db.profiles.get('terminal')
  if (!value) {
    if (localStorage.getItem(enrollmentMarker)) {
      throw new TerminalError('recovery-required', 'Local terminal state is missing.')
    }
    throw new TerminalError('unprovisioned', 'No local terminal profile.')
  }
  if (!value.identity || value.identity.provisioningId !== localStorage.getItem(enrollmentMarker) ||
      !isId(value.identity.terminalId) || !isId(value.identity.branchId) ||
      !isId(value.identity.datasetId) || !isId(value.businessEventId) ||
      !isTimestamp(value.activatedAt) || !isTimestamp(value.provisionedAt) ||
      !isTimestamp(value.lastSuccessfulContact) || !/^[A-Za-z0-9_-]{43}$/.test(value.credential) ||
      !Number.isSafeInteger(value.allocationGeneration) || value.allocationGeneration < 1 ||
      !Array.isArray(value.grantIds) || !value.grantIds.length || !value.grantIds.every(isId) ||
      !Number.isSafeInteger(value.initialSequence) || value.initialSequence < 0 ||
      !Number.isSafeInteger(value.lastSequence) || value.lastSequence < value.initialSequence ||
      !Number.isSafeInteger(value.assignedRights) || value.assignedRights < 1 ||
      !Number.isSafeInteger(value.inventoryCount) || value.inventoryCount < value.assignedRights ||
      !value.progress || (value.activeIncident !== null && !isId(value.activeIncident))) {
    throw new TerminalError('recovery-required', 'Incomplete local enrollment.')
  }
  return value
}

export function requireActive(value: Profile): void {
  if (value.blocked) {
    throw new TerminalError(value.blocked === 'INVALID_GENERATION' ? 'invalid-generation' : 'recovery-required',
      value.error ?? 'Terminal is blocked.')
  }
}

export async function ledger() {
  const current = await profile()
  const rights = await db.rights.toArray()
  const operations = await db.operations.orderBy('event.sequence').toArray()
  const byId = new Map(rights.map(right => [right.rightId, right]))
  const spent = new Set<string>()
  const invalid = () => new TerminalError('recovery-required', 'The local ledger is incomplete or inconsistent.')
  const assigned = rights.filter(right => right.grantId !== null)
  if (current.activeIncident && !(await db.incidents.get(current.activeIncident))) throw invalid()
  if (rights.length !== current.inventoryCount || assigned.length !== current.assignedRights ||
      assigned.filter(right => right.booked).length !== current.initialSequence ||
      operations.length !== current.lastSequence - current.initialSequence ||
      assigned.some(right => !current.grantIds.includes(right.grantId!))) throw invalid()
  for (const [index, row] of operations.entries()) {
    const event = row.event
    const expectedStatus = row.receipt?.status === 'accepted' || row.receipt?.status === 'duplicate' ? 'synced'
      : row.receipt?.status === 'rejected' ? 'rejected' : 'pending'
    if (row.status !== expectedStatus || (row.receipt && (
      row.receipt.eventId !== event.eventId || !isTimestamp(row.receipt.decidedAt) ||
      !isTimestamp(row.receivedAt) || !Number.isSafeInteger(row.batchId)
    ))) throw invalid()
    if (event.sequence !== current.initialSequence + index + 1 ||
        event.businessEventId !== current.businessEventId || event.allocationGeneration !== current.allocationGeneration ||
        event.payloadVersion !== 1 || !isId(event.eventId) || !isTimestamp(event.occurredAt) ||
        (event.requestedRightId && !byId.has(event.requestedRightId))) throw invalid()
    if (event.outcome === 'confirmed') {
      const right = byId.get(event.rightId)
      if (!right?.grantId || right.booked || right.consumedBy !== event.eventId ||
          (event.requestedRightId && event.requestedRightId !== event.rightId)) throw invalid()
      spent.add(event.rightId)
    } else if (event.outcome !== 'waitlisted' || event.rightId !== null) throw invalid()
  }
  if (rights.some(right => !isId(right.rightId) || !isId(right.label) ||
      typeof right.booked !== 'boolean' || (right.consumedBy !== null && !spent.has(right.rightId)))) throw invalid()
  return { current, rights, operations, byId }
}

export function pending() {
  return db.operations.where('[status+event.sequence]').between(
    ['pending', Dexie.minKey], ['pending', Dexie.maxKey], true, true,
  )
}
