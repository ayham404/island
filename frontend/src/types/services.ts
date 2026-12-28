import type {
  BookingEvent, CommandCenter, DatasetId, Grant, IncidentTiming, SyncBatch, SyncResult,
  TerminalId, TerminalIdentity, TerminalSnapshot,
} from './domain'
import type { Allocation, Comparison, Forecast, Scenario } from './simulation'

export type Connectivity = 'checking' | 'online' | 'unavailable'

export interface HealthService {
  checkHealth(signal?: AbortSignal): Promise<Exclude<Connectivity, 'checking'>>
}

export interface SimulationService {
  recommend(forecast: Forecast): Allocation
  compare(scenario: Scenario, plans: readonly Allocation[]): Comparison
}

export interface TerminalService {
  provision(grant: Grant): Promise<void>
  snapshot(): Promise<TerminalSnapshot>
  confirmBooking(): Promise<BookingEvent>
  synchronize(): Promise<SyncResult>
}

export interface BusinessApi {
  commandCenter(datasetId: DatasetId, signal?: AbortSignal): Promise<CommandCenter>
  issueGrant(
    datasetId: DatasetId,
    terminalId: TerminalId,
    count: number,
    idempotencyKey: string,
  ): Promise<Grant>
  heartbeat(identity: TerminalIdentity, pending: number): Promise<void>
  reportIncident(identity: TerminalIdentity, incident: IncidentTiming): Promise<void>
  sync(batch: SyncBatch): Promise<SyncResult>
}
