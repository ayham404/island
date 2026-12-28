export type DatasetId = 'branches' | 'two-terminals'
export type BranchId = string
export type TerminalId = string
export type RightId = string
export type EventId = string
export type UtcTimestamp = string

export interface TerminalIdentity {
  readonly datasetId: DatasetId
  readonly branchId: BranchId
  readonly terminalId: TerminalId
  readonly provisioningId: string
}

// A grant contains only newly assigned rights. Persist it once, keyed by grantId.
export interface Grant {
  readonly grantId: string
  readonly identity: TerminalIdentity
  readonly rightIds: readonly RightId[]
}

export type BookingOutcome =
  | { readonly outcome: 'confirmed'; readonly rightId: RightId }
  | { readonly outcome: 'waitlisted'; readonly rightId: null }

export type BookingEvent = BookingOutcome & {
  readonly eventId: EventId
  readonly sequence: number
  readonly occurredAt: UtcTimestamp
  readonly incidentId: string | null
}

export type Receipt =
  | { readonly eventId: EventId; readonly status: 'accepted' | 'duplicate' }
  | { readonly eventId: EventId; readonly status: 'rejected'; readonly reason: string }

export interface SyncBatch {
  readonly identity: TerminalIdentity
  readonly events: readonly BookingEvent[]
}

export interface SyncResult {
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

export interface CommandCenter {
  readonly datasetId: DatasetId
  readonly asOf: UtcTimestamp
  readonly capacity: number
  readonly available: number
  readonly terminals: readonly TerminalReport[]
  readonly activity: readonly Activity[]
  readonly incidents: readonly IncidentReport[]
}
