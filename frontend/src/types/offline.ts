import type {
  BookingEvent, EventScope, Grant, LocalOperation, Receipt, RightId, TerminalIdentity, UtcTimestamp,
} from './domain'

export type TerminalState = 'UNPROVISIONED' | 'PROVISIONING' | 'READY' | 'OFFLINE_READY'
  | 'RECOVERY_REQUIRED' | 'INVALID_GENERATION'

export type ConnectionState = 'CONNECTED' | 'CONNECTION_UNCERTAIN' | 'OFFLINE'
  | 'RECONNECTING' | 'SYNCHRONIZING' | 'SYNC_ERROR'

export interface Enrollment extends EventScope {
  readonly identity: TerminalIdentity
  readonly credential: string
  readonly provisionedAt: UtcTimestamp
  readonly bookingValueMinor: number
  readonly grants: readonly Grant[]
}

export interface Flight {
  readonly airline: string
  readonly flightNumber: string
  readonly departure: string
  readonly destination: string
  readonly rows: number
  readonly columns: readonly string[]
}

export interface InventoryItem {
  readonly rightId: RightId
  readonly label: string
  readonly booked: boolean
}

export interface Activation extends Omit<Enrollment, 'credential'> {
  readonly activatedAt: UtcTimestamp
  readonly lastSequence: number
  readonly inventory: readonly InventoryItem[]
  readonly flight: Flight | null
}

export interface Availability {
  readonly rightId: RightId
  readonly label: string
  readonly state: 'BOOKED' | 'LOCAL_AVAILABLE' | 'LOCAL_CONSUMED' | 'REMOTE_UNKNOWN'
  readonly locallyConfirmable: boolean
  readonly waitlistedRequests: number
}

export interface Readiness {
  readonly state: TerminalState
  readonly shellAvailable: boolean
  readonly databaseAvailable: boolean
  readonly storagePersistent: boolean
  readonly provisioned: boolean
  readonly assignedRights: number
  readonly remainingRights: number
  readonly pendingCount: number
  readonly identity: TerminalIdentity | null
  readonly scope: EventScope | null
  readonly flight: Flight | null
  readonly lastSuccessfulContact: UtcTimestamp | null
  readonly error: string | null
}

export interface BookingInput {
  readonly businessEventId: string
  readonly requestedResourceId?: RightId
  readonly passengerDisplayName?: string
  readonly operationId?: string
}

export interface BookingResult extends LocalOperation {
  readonly bookingId: string
  readonly operationId: string
  readonly terminalId: string
  readonly requestedResourceId: RightId | null
  readonly resourceId: RightId | null
  readonly resourceLabel: string | null
  readonly passengerDisplayName: string | null
  readonly recordedAt: UtcTimestamp
  readonly offline: boolean
  readonly receipt: Receipt | null
  readonly receivedAt: UtcTimestamp | null
  readonly batchId: number | null
}

export interface SyncProgress {
  readonly attempted: number
  readonly accepted: number
  readonly duplicate: number
  readonly rejected: number
  readonly retryable: number
  readonly pending: number
}

export interface SyncStatus extends SyncProgress {
  readonly sending: boolean
  readonly error: string | null
  readonly lastSuccessfulContact: UtcTimestamp | null
}

export interface ConnectivityEvent {
  readonly previous: ConnectionState
  readonly state: ConnectionState
  readonly at: UtcTimestamp
}

export type TimelineData =
  | { type: 'TERMINAL_PROVISIONED' }
  | { type: 'RESOURCES_ALLOCATED'; rightIds: readonly RightId[] }
  | { type: 'BOOKING_REQUESTED'; operationId: string; rightId: RightId | null }
  | { type: 'CONNECTIVITY_LOST' | 'ISLAND_MODE_ACTIVATED' | 'CONNECTIVITY_RESTORED'; incidentId: string }
  | { type: 'BOOKING_CONFIRMED' | 'OFFLINE_BOOKING_CONFIRMED' | 'REQUEST_WAITLISTED' | 'RESOURCE_EXHAUSTED'; operationId: string; rightId: RightId | null }
  | { type: 'SYNC_STARTED' | 'SYNC_PROGRESS' | 'SYNC_COMPLETED'; progress: SyncProgress }
  | { type: 'OPERATION_ACKNOWLEDGED' | 'DUPLICATE_RECONCILED' | 'OPERATION_REJECTED'; operationId: string; receivedAt: UtcTimestamp; receipt: Receipt }
  | { type: 'SYNC_ERROR' | 'RECOVERY_REQUIRED' | 'INVALID_GENERATION'; reason: string }

export type OperationalEvent = Readonly<TimelineData & { at: UtcTimestamp; sequence: number }>
export type PendingEvent = TimelineData & { at: UtcTimestamp }

export interface OutboxEntry {
  readonly event: BookingEvent
  readonly status: LocalOperation['status']
  readonly passengerDisplayName: string | null
  readonly offline: boolean
  readonly receipt: Receipt | null
  readonly receivedAt: UtcTimestamp | null
  readonly batchId: number | null
}
