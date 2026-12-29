import type {
  BookingEvent, CommandCenter, DatasetId, EventScope, Grant, IncidentTiming, SyncBatch, SyncResult,
  SurvivalEstimate, TerminalId, TerminalIdentity, TerminalSnapshot,
} from './domain'
import type {
  Availability, BookingInput, BookingResult, ConnectionState, ConnectivityEvent, Enrollment,
  OperationalEvent, Readiness, SyncProgress, SyncStatus,
} from './offline'
import type {
  Allocation, AllocationRecommendation, Comparison, Forecast, PlanResult,
  Scenario, ScenarioComparison, SimulationInput,
} from './simulation'

export type Connectivity = 'checking' | 'online' | 'unavailable'

export interface HealthService {
  checkHealth(signal?: AbortSignal): Promise<Exclude<Connectivity, 'checking'>>
}

export interface SimulationService {
  recommend(forecast: Forecast): Allocation
  recommendAllocation(forecast: Forecast, original: Allocation): AllocationRecommendation
  simulate(scenario: Scenario, allocation: Allocation): PlanResult
  compare(scenario: Scenario, plans: readonly Allocation[]): Comparison
  compareStrategies(input: SimulationInput): ScenarioComparison
}

export interface TerminalService {
  start(): Promise<Readiness>
  stop(): void
  getState(): Promise<Readiness>
  provision(enrollment: Enrollment): Promise<Readiness>
  getAssignedRights(): Promise<readonly Availability[]>
  getSeatAvailability(): Promise<readonly Availability[]>
  snapshot(): Promise<TerminalSnapshot>
  confirmBooking(): Promise<BookingEvent>
  synchronize(): Promise<SyncProgress>
}

export interface BookingService {
  requestBooking(input: BookingInput): Promise<BookingResult>
  getRecentBookings(limit?: number): Promise<readonly BookingResult[]>
  getWaitlistedRequests(): Promise<readonly BookingResult[]>
  getBookingById(id: string): Promise<BookingResult | null>
}

export interface ConnectivityService {
  getState(): ConnectionState
  subscribe(listener: (event: ConnectivityEvent) => void): () => void
  checkNow(): Promise<ConnectionState>
}

export interface SyncService {
  getStatus(): Promise<SyncStatus>
  getPendingOperations(): Promise<readonly BookingResult[]>
  synchronize(): Promise<SyncProgress>
  retry(): Promise<SyncProgress>
  subscribe(listener: (status: SyncStatus) => void): () => void
}

export interface RecoveryService {
  getTimeline(): Promise<readonly OperationalEvent[]>
}

export interface SurvivalService {
  getEstimate(observationMinutes?: number, minimumSamples?: number): Promise<SurvivalEstimate>
}

export interface BusinessApi {
  commandCenter(datasetId: DatasetId, signal?: AbortSignal): Promise<CommandCenter>
  issueGrant(
    datasetId: DatasetId,
    terminalId: TerminalId,
    count: number,
    idempotencyKey: string,
    scope: EventScope,
  ): Promise<Grant>
  heartbeat(identity: TerminalIdentity, pending: number): Promise<void>
  reportIncident(identity: TerminalIdentity, incident: IncidentTiming): Promise<void>
  sync(batch: SyncBatch): Promise<SyncResult>
}
