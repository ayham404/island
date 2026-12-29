import type { Activity, CommandCenter, EventScope, IncidentReport, ResourceRight, TerminalReport } from './domain'
import type { BookingResult, ConnectionState, Flight, InventoryItem, OperationalEvent, SyncProgress } from './offline'
import type { Allocation, Forecast } from './simulation'

export type SeatOwner = 'A' | 'B'
export interface DemoScope extends EventScope {
  readonly datasetId: 'last-seat'
  readonly authorizedTerminal: SeatOwner
}

export interface LiveTerminal extends TerminalReport {
  readonly lastSynchronizedAt: string | null
  readonly recoveryRequestedAt: string | null
  readonly activatedAt: string | null
}

export interface LiveSnapshot extends CommandCenter {
  readonly terminals: readonly LiveTerminal[]
  readonly flight?: Flight
  readonly inventory?: readonly InventoryItem[]
}

export interface RecoveryReport extends EventScope, Pick<CommandCenter, 'requests' | 'confirmed' | 'waitlisted' | 'processedValueMinor' | 'waitlistedValueMinor'> {
  readonly duplicate: number
  readonly rejected: number
  readonly retryable: number
  readonly accepted: number
  readonly flight?: Flight
  readonly inventory?: readonly InventoryItem[]
  readonly terminals: readonly LiveTerminal[]
  readonly datasetId: string
  readonly asOf: string
  readonly bookingValueMinor: number
  readonly timeline: readonly Activity[]
  readonly incidents: readonly IncidentReport[]
  readonly batches: readonly {
    terminalId: string
    receivedAt: string
    batchId: number
    receipts: readonly { eventId: string | null; status: string; reason: string | null }[]
  }[]
}

export interface OperatorService {
  signIn(code: string): Promise<void>
  signOut(): Promise<void>
  commandCenter(datasetId: string, signal?: AbortSignal): Promise<LiveSnapshot>
  recovery(datasetId: string, signal?: AbortSignal): Promise<RecoveryReport>
}

export interface LastSeatController {
  initialize(): Promise<DemoScope>
  reset(generation: number, owner: SeatOwner): Promise<DemoScope>
  reverseOwnership(scope: DemoScope): Promise<DemoScope>
  disconnect(): Promise<ConnectionState>
  request(passengerDisplayName: string, operationId?: string): Promise<BookingResult>
  reconnect(): Promise<ConnectionState>
  synchronize(): Promise<SyncProgress>
  retry(): Promise<SyncProgress>
}

export interface NetworkControl {
  setOffline(offline: boolean): Promise<void>
}

export interface DemandScenario {
  readonly name: string
  readonly demand: Allocation
  readonly weight?: number
}

export interface StrategyInput extends Forecast {
  readonly scenarios: readonly DemandScenario[]
  readonly minimums?: Allocation
}

export interface ScenarioEvaluation extends DemandScenario {
  readonly requests: number
  readonly confirmed: number
  readonly waitlisted: number
  readonly unused: number
  readonly stranded: number
  readonly fulfillment: number | null
}

export interface StrategyResult {
  readonly allocation: Allocation
  readonly scenarios: readonly ScenarioEvaluation[]
  readonly score: number | null
  readonly average: number | null
  readonly worstCase: number | null
  readonly explanation: string
}

export interface StrategyComparison {
  readonly equal: StrategyResult
  readonly forecast: StrategyResult
  readonly robust: StrategyResult
  readonly exact: boolean
  readonly recommendation: string
}

export interface BlackBoxEvent {
  readonly id: string
  readonly terminalId: string
  readonly sequence: number
  readonly at: string
  readonly receivedAt: string | null
  readonly change: number
  readonly event: OperationalEvent
}

export interface IncidentSummary {
  readonly confirmed: number
  readonly waitlisted: number
  readonly unused: number
  readonly stranded: number
  readonly duplicatesPrevented: number
  readonly estimatedValueMinor: number | null
}

export interface BlackBox {
  readonly events: readonly BlackBoxEvent[]
  readonly summary: IncidentSummary
  readonly cursor: number
  readonly visible: readonly BlackBoxEvent[]
  readonly current: IncidentSummary
  step(delta: number): BlackBox
  replay(): BlackBox
}

export interface Counterfactual {
  readonly mode: 'simulation'
  readonly historical: ScenarioEvaluation
  readonly alternative: ScenarioEvaluation
}

export interface Transfer {
  readonly id: string
  readonly from: string
  readonly to: string
  readonly count: number
  readonly rightIds: readonly string[]
  readonly status: 'interrupted' | 'completed'
}

export interface RescueState {
  readonly mode: 'simulation'
  readonly localLink: boolean
  readonly rights: readonly ResourceRight[]
  readonly waiting: Allocation
  readonly transfers: readonly Transfer[]
}
