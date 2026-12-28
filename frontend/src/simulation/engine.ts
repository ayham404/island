import { decideBooking } from '../domain/booking'
import { generateSyntheticRights, validateAllocationPlan, verifyConservation } from '../domain/rights'
import { DomainError } from '../domain/validation'
import type { BookingOperation, ResourceRight } from '../types/domain'
import type {
  Allocation, BranchSimulationResult, OperationalMetrics, PlanResult,
  Request, Scenario, SimulationEvent, SimulationEventData,
} from '../types/simulation'
import { generateRequests } from './requests'

function percent(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator * 100 / denominator
}

function metrics(requests: number, completed: number, allocated: number, unitValue: number): OperationalMetrics {
  const waitlisted = requests - completed
  return {
    requests, completed, waitlisted, unused: allocated - completed,
    fulfillmentPercent: percent(completed, requests),
    processedValueMinor: completed * unitValue,
    waitlistedValueMinor: waitlisted * unitValue,
  }
}

interface BranchRun {
  readonly rights: readonly ResourceRight[]
  readonly completed: number
  readonly exhaustionMinute: number | null
}

function runPlan(
  scenario: Scenario, allocation: Allocation, requests: readonly Request[], planIndex: number,
): PlanResult {
  const { capacity, durationMinutes, hourlyDemand, bookingValueMinor = 0 } = scenario
  const ids = Object.keys(hourlyDemand).sort()
  const reserve = validateAllocationPlan(capacity, allocation, ids)
  const resource = { resourceId: `simulation-${planIndex}`, capacity }
  const rights = generateSyntheticRights(resource, allocation)
  const operations = new Map<string, BookingOperation>()
  const spentRights = new Map<string, ResourceRight>()
  const timeline: SimulationEvent[] = []
  function emit(minute: number, data: SimulationEventData) {
    const sequence = timeline.length + 1
    timeline.push({ ...data, sequence, minute, eventId: `plan-${planIndex}-event-${sequence}` })
  }

  const assigned = new Map(ids.map(id => [id, [] as ResourceRight[]]))
  for (const right of rights) {
    if (right.ownerId !== null) assigned.get(right.ownerId)!.push(right)
  }
  const branches = new Map<string, BranchRun>(ids.map(id => [id, {
    rights: assigned.get(id)!,
    completed: 0,
    exhaustionMinute: allocation[id] === 0 ? 0 : null,
  }]))

  const initial = { ...allocation }
  emit(0, { type: 'SIMULATION_STARTED', capacity, allocation: initial })
  emit(0, { type: 'OUTAGE_STARTED' })
  for (const branchId of ids) {
    const remaining = allocation[branchId]!
    emit(0, { type: 'BRANCH_ISOLATED', branchId, remaining })
    emit(0, { type: 'ISLAND_MODE_ACTIVATED', branchId, remaining })
    if (remaining === 0) emit(0, { type: 'ALLOCATION_EXHAUSTED', branchId, remaining })
  }

  for (const [index, { branchId, minute }] of requests.entries()) {
    const branch = branches.get(branchId)!
    const requestId = `request-${index + 1}`
    const remaining = branch.rights.length - branch.completed
    emit(minute, { type: 'BOOKING_REQUESTED', branchId, requestId, remaining })
    const { operation, spent } = decideBooking({
      eventId: requestId, ownerId: branchId, resourceId: resource.resourceId, requestedAt: minute,
    }, branch.rights[branch.completed], operations.get(requestId))
    operations.set(requestId, operation)
    if (!spent) {
      emit(minute, { type: 'BOOKING_WAITLISTED', branchId, requestId, remaining: 0, change: 0 })
      continue
    }
    spentRights.set(spent.rightId, spent)
    const after = remaining - 1
    branches.set(branchId, {
      rights: branch.rights, completed: branch.completed + 1,
      exhaustionMinute: after === 0 ? minute : null,
    })
    emit(minute, {
      type: 'BOOKING_CONFIRMED', branchId, requestId, rightId: spent.rightId, remaining: after, change: -1,
    })
    if (after === 0) {
      emit(minute, { type: 'ALLOCATION_EXHAUSTED', branchId, remaining: 0 })
    } else if (after === Math.max(1, Math.floor(branch.rights.length / 5))) {
      emit(minute, { type: 'RESOURCE_WARNING', branchId, remaining: after })
    }
  }

  const byBranch = Object.fromEntries(ids.map(id => {
    const branch = branches.get(id)!
    const initialAllocation = branch.rights.length
    const result: BranchSimulationResult = {
      ...metrics(scenario.observedRequests[id]!, branch.completed, initialAllocation, bookingValueMinor),
      initialAllocation, hourlyDemand: hourlyDemand[id]!,
      utilizationPercent: percent(branch.completed, initialAllocation),
      exhaustionMinute: branch.exhaustionMinute,
      state: branch.exhaustionMinute === null ? 'operating' : 'exhausted',
    }
    return [id, result]
  }))
  const counts = verifyConservation(resource, rights.map(right => spentRights.get(right.rightId) ?? right))
  if (counts.available !== reserve || operations.size !== requests.length) {
    throw new DomainError('conservation', 'The simulation must account for each right and request once.')
  }
  const allocated = capacity - reserve
  const totals = metrics(requests.length, counts.consumed, allocated, bookingValueMinor)
  emit(durationMinutes, { type: 'OUTAGE_ENDED' })
  emit(durationMinutes, { type: 'SIMULATION_COMPLETED', metrics: totals })

  return {
    ...totals, capacity, allocation: initial, allocated, reserve, byBranch, timeline,
    stranded: Math.min(totals.unused, totals.waitlisted),
    exhaustedBranches: ids.filter(id => byBranch[id]!.state === 'exhausted').length,
    unsatisfiedBranches: ids.filter(id => byBranch[id]!.waitlisted > 0).length,
  }
}

export function simulate(scenario: Scenario, allocation: Allocation): PlanResult {
  return runPlan(scenario, allocation, generateRequests(scenario), 0)
}

export function compare(scenario: Scenario, plans: readonly Allocation[]) {
  if (plans.length === 0) throw new DomainError('invalid-allocation', 'Provide at least one allocation plan.')
  const requests = generateRequests(scenario)
  const results = plans.map((plan, index) => runPlan(scenario, plan, requests, index))
  return { requests, results }
}
