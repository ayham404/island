import type { BranchId } from './domain'

export type Allocation = Readonly<Record<BranchId, number>>

export interface Forecast {
  readonly capacity: number
  readonly hourlyDemand: Readonly<Record<BranchId, number>>
}

export interface Scenario extends Forecast {
  readonly durationMinutes: number
  readonly observedRequests: Readonly<Record<BranchId, number>>
  readonly bookingValueMinor: number
  readonly seed: number
}

export interface Request {
  readonly branchId: BranchId
  readonly minute: number
}

export interface PlanResult {
  readonly allocation: Allocation
  readonly completed: number
  readonly waitlisted: number
  readonly unused: number
  readonly fulfillmentPercent: number | null
  readonly processedValueMinor: number
  readonly byBranch: Readonly<Record<BranchId, {
    readonly completed: number
    readonly waitlisted: number
    readonly unused: number
  }>>
}

export interface Comparison {
  readonly requests: readonly Request[]
  readonly results: readonly PlanResult[]
}
