import type { Branch, BranchId, RightId } from './domain'

export type Allocation = Readonly<Record<BranchId, number>>

export interface Forecast {
  readonly capacity: number
  readonly hourlyDemand: Readonly<Record<BranchId, number>>
  readonly branches?: readonly Branch[]
  readonly forecastMinutes?: number
  readonly reserve?: number
}

export interface AllocationRecommendation {
  readonly original: Allocation
  readonly recommended: Allocation
  readonly difference: Allocation
  readonly weights: Readonly<Record<BranchId, number>>
  readonly reserve: number
  readonly forecastMinutes: number
  readonly summary: string
}

export interface Request {
  readonly branchId: BranchId
  readonly minute: number
}

export interface Scenario extends Forecast {
  readonly durationMinutes: number
  readonly observedRequests: Readonly<Record<BranchId, number>>
  readonly bookingValueMinor?: number
  readonly seed?: number
  readonly requests?: readonly Request[]
}

export interface SimulationInput extends Scenario {
  readonly currentAllocation: Allocation
}

export interface OperationalMetrics {
  readonly requests: number
  readonly completed: number
  readonly waitlisted: number
  readonly unused: number
  readonly fulfillmentPercent: number | null
  readonly processedValueMinor: number
  readonly waitlistedValueMinor: number
}

export interface BranchSimulationResult extends OperationalMetrics {
  readonly initialAllocation: number
  readonly hourlyDemand: number
  readonly utilizationPercent: number | null
  readonly exhaustionMinute: number | null
  readonly state: 'operating' | 'exhausted'
}

export type SimulationEventData =
  | { readonly type: 'SIMULATION_STARTED'; readonly capacity: number; readonly allocation: Allocation }
  | { readonly type: 'OUTAGE_STARTED' | 'OUTAGE_ENDED' }
  | { readonly type: 'BRANCH_ISOLATED' | 'ISLAND_MODE_ACTIVATED'; readonly branchId: BranchId; readonly remaining: number }
  | { readonly type: 'BOOKING_REQUESTED'; readonly branchId: BranchId; readonly requestId: string; readonly remaining: number }
  | { readonly type: 'BOOKING_CONFIRMED'; readonly branchId: BranchId; readonly requestId: string; readonly rightId: RightId; readonly remaining: number; readonly change: -1 }
  | { readonly type: 'BOOKING_WAITLISTED'; readonly branchId: BranchId; readonly requestId: string; readonly remaining: 0; readonly change: 0 }
  | { readonly type: 'RESOURCE_WARNING' | 'ALLOCATION_EXHAUSTED'; readonly branchId: BranchId; readonly remaining: number }
  | { readonly type: 'SIMULATION_COMPLETED'; readonly metrics: OperationalMetrics }

export type SimulationEvent = SimulationEventData & {
  readonly eventId: string
  readonly sequence: number
  readonly minute: number
}

export interface PlanResult extends OperationalMetrics {
  readonly allocation: Allocation
  readonly capacity: number
  readonly allocated: number
  readonly reserve: number
  readonly stranded: number
  readonly exhaustedBranches: number
  readonly unsatisfiedBranches: number
  readonly byBranch: Readonly<Record<BranchId, BranchSimulationResult>>
  readonly timeline: readonly SimulationEvent[]
}

export interface Comparison {
  readonly requests: readonly Request[]
  readonly results: readonly PlanResult[]
}

export interface MetricDifference {
  readonly completed: number
  readonly waitlisted: number
  readonly unused: number
  readonly fulfillmentPoints: number | null
  readonly processedValueMinor: number
  readonly waitlistedValueMinor: number
}

export interface ScenarioComparison {
  readonly requests: readonly Request[]
  readonly baseline: PlanResult
  readonly recommended: PlanResult
  readonly recommendation: AllocationRecommendation
  readonly difference: MetricDifference & {
    readonly stranded: number
    readonly byBranch: Readonly<Record<BranchId, MetricDifference>>
  }
  readonly outcome: 'improved' | 'unchanged' | 'worse'
}
