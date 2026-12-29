export type DatasetId = string
export type BranchId = string
export type TerminalId = string
export type RightId = string
export type EventId = string
export type UtcTimestamp = string

export interface Branch {
  readonly id: BranchId
  readonly name: string
}

export interface BusinessResource {
  readonly resourceId: string
  readonly capacity: number
}

// A pool is scoped to one business resource. Its owners are terminals or simulated branches.
export type ResourceRight = {
  readonly resourceId: string
  readonly rightId: RightId
} & (
  | { readonly state: 'available'; readonly ownerId: null; readonly generation: 0; readonly consumedBy: null }
  | { readonly state: 'allocated'; readonly ownerId: string; readonly generation: number; readonly consumedBy: null }
  | { readonly state: 'consumed'; readonly ownerId: string; readonly generation: number; readonly consumedBy: EventId }
)

export interface BookingRequest {
  readonly eventId: EventId
  readonly resourceId: string
  readonly ownerId: string
  // UTC timestamp for a terminal, relative minute for a simulation.
  readonly requestedAt: UtcTimestamp | number
}

export interface SurvivalInput {
  readonly remainingRights: number
  readonly observedRequests: number
  readonly observationMinutes: number
  readonly minimumSamples?: number
}

export type SurvivalEstimate = {
  readonly requestsPerMinute: number
} & (
  | { readonly available: true; readonly minutes: number; readonly reason: null }
  | { readonly available: false; readonly minutes: null; readonly reason: 'no-demand' | 'insufficient-history' }
)

export interface TerminalIdentity {
  readonly datasetId: DatasetId
  readonly branchId: BranchId
  readonly terminalId: TerminalId
  readonly provisioningId: string
}

export interface EventScope {
  readonly businessEventId: string
  readonly allocationGeneration: number
}

// A grant is a historical assignment. Only unspent IDs are usable.
export interface Grant extends EventScope {
  readonly grantId: string
  readonly identity: TerminalIdentity
  readonly rightIds: readonly RightId[]
  readonly consumedRightIds: readonly RightId[]
  readonly issuedAt: UtcTimestamp
}

export type BookingOutcome =
  | { readonly outcome: 'confirmed'; readonly rightId: RightId }
  | { readonly outcome: 'waitlisted'; readonly rightId: null }

export type BookingOperation = BookingRequest & BookingOutcome

export interface BookingState {
  readonly resource: BusinessResource
  readonly rights: readonly ResourceRight[]
  readonly operations: ReadonlyMap<EventId, BookingOperation>
}

export interface BookingTransition {
  readonly state: BookingState
  readonly operation: BookingOperation
  readonly duplicate: boolean
}

export type BookingEvent = BookingOutcome & EventScope & {
  readonly payloadVersion: 1
  readonly requestedRightId?: RightId | null
  readonly eventId: EventId
  readonly sequence: number
  readonly occurredAt: UtcTimestamp
  readonly incidentId: string | null
}

export type Receipt = { readonly decidedAt: UtcTimestamp } & (
  | { readonly eventId: EventId; readonly status: 'accepted' | 'duplicate' }
  | { readonly eventId: EventId | null; readonly status: 'rejected' | 'retryable'; readonly reason: string }
)

export interface SyncBatch {
  readonly identity: TerminalIdentity
  readonly events: readonly BookingEvent[]
}

export interface SyncResult {
  readonly batchId: number
  readonly receipts: readonly Receipt[]
  readonly receivedAt: UtcTimestamp
}

export interface LocalOperation {
  readonly event: BookingEvent
  readonly status: 'pending' | 'synced' | 'rejected'
  readonly rejectionReason: string | null
}

export interface TerminalSnapshot {
  readonly identity: TerminalIdentity
  readonly assignedRights: number
  readonly remainingRights: number
  readonly pendingCount: number
  readonly recent: readonly LocalOperation[]
  readonly estimatedMinutesRemaining: number | null
}

export interface TerminalReport {
  readonly terminalId: TerminalId
  readonly branchId: BranchId
  readonly lastSeenAt: UtcTimestamp | null
  readonly freshness: 'current' | 'stale' | 'unknown'
  readonly allocated: number
  readonly confirmed: number
  readonly waitlisted: number
  readonly pending: number | null
}

export interface Activity {
  readonly terminalId: TerminalId
  readonly event: BookingEvent
  readonly receivedAt: UtcTimestamp
}

export interface IncidentTiming {
  readonly incidentId: string
  readonly startedAt: UtcTimestamp
  readonly recoveredAt: UtcTimestamp | null
}

export interface IncidentReport extends IncidentTiming {
  readonly terminalId: TerminalId
  readonly confirmed: number
  readonly waitlisted: number
  readonly timeline: readonly Activity[]
}

export interface CommandCenter extends EventScope {
  readonly serverStatus: 'ok'
  readonly allocated: number
  readonly confirmed: number
  readonly waitlisted: number
  readonly requests: number
  readonly bookingValueMinor: number
  readonly processedValueMinor: number
  readonly waitlistedValueMinor: number
  readonly datasetId: DatasetId
  readonly asOf: UtcTimestamp
  readonly capacity: number
  readonly available: number
  readonly terminals: readonly TerminalReport[]
  readonly activity: readonly Activity[]
  readonly incidents: readonly IncidentReport[]
}
