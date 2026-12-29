import type { Allocation, PlanResult, SimulationEvent } from '../../simulation'

export type LinkState = 'connected' | 'isolated' | 'reconnecting' | 'synchronizing' | 'recovered' | 'unknown'
/** `stale` is the server's view of a branch it cannot reach. It never implies local activity. */
export type BranchStatus = LinkState | 'warning' | 'exhausted' | 'stale'

/** What one branch looks like at one moment. */
export interface BranchFrame {
  readonly link: LinkState
  readonly status: BranchStatus
  readonly allocation: number
  readonly remaining: number
  readonly confirmed: number
  readonly waitlisted: number
}

export interface TotalsFrame {
  readonly requests: number
  readonly confirmed: number
  readonly waitlisted: number
  readonly remaining: number
  readonly fulfillmentPercent: number | null
}

export type MilestoneType = Exclude<
  SimulationEvent['type'],
  'BOOKING_REQUESTED' | 'BOOKING_CONFIRMED' | 'BOOKING_WAITLISTED'
>

export interface Milestone {
  readonly sequence: number
  readonly minute: number
  readonly type: MilestoneType
  readonly branchId: string | null
  /** Share of the outage passed, on the same scale as the request marks. */
  readonly position: number
}

interface BranchTrack {
  readonly allocation: number
  /** Ascending event sequences, so a count at any cursor is one binary search. */
  readonly confirmedAt: Uint32Array
  readonly waitlistedAt: Uint32Array
  readonly isolatedAt: number
  readonly warningAt: number
  readonly exhaustedAt: number
  /** Position of each request in the shared stream, and whether it was confirmed. */
  readonly requestIndex: Uint32Array
  readonly requestConfirmed: Uint8Array
}

/**
 * A compact, randomly seekable view of one engine timeline.
 * Everything here is read from emitted events. Nothing is recalculated.
 */
export interface Track {
  readonly ids: readonly string[]
  readonly branches: Readonly<Record<string, BranchTrack>>
  readonly allocation: Allocation
  readonly allocated: number
  readonly reserve: number
  readonly durationMinutes: number
  readonly requestCount: number
  /** Sequence of the final event caused by request i. */
  readonly requestEnd: Uint32Array
  readonly outageStart: number
  readonly introEnd: number
  readonly outageEnd: number
  readonly lastSequence: number
  readonly milestones: readonly Milestone[]
}

const never = Number.POSITIVE_INFINITY

export function compileTrack(plan: PlanResult, durationMinutes: number): Track {
  const ids = Object.keys(plan.byBranch)
  const building = new Map(ids.map(id => [id, {
    confirmedAt: new Uint32Array(plan.byBranch[id]!.completed),
    waitlistedAt: new Uint32Array(plan.byBranch[id]!.waitlisted),
    requestIndex: new Uint32Array(plan.byBranch[id]!.requests),
    requestConfirmed: new Uint8Array(plan.byBranch[id]!.requests),
    confirmed: 0, waitlisted: 0,
    isolatedAt: never, warningAt: never, exhaustedAt: never,
  }]))
  const requestEnd = new Uint32Array(plan.requests)
  const milestones: Milestone[] = []
  let request = -1
  let introEnd = 1
  let outageStart = never
  let outageEnd = never

  for (const event of plan.timeline) {
    const { sequence, minute } = event
    switch (event.type) {
      case 'BOOKING_REQUESTED':
        request++
        break
      case 'BOOKING_CONFIRMED':
      case 'BOOKING_WAITLISTED': {
        const branch = building.get(event.branchId)!
        const index = branch.confirmed + branch.waitlisted
        branch.requestIndex[index] = request
        if (event.type === 'BOOKING_CONFIRMED') {
          branch.requestConfirmed[index] = 1
          branch.confirmedAt[branch.confirmed++] = sequence
        } else {
          branch.waitlistedAt[branch.waitlisted++] = sequence
        }
        break
      }
      default: {
        const branchId = 'branchId' in event ? event.branchId : null
        const position = minute >= durationMinutes ? 1 : plan.requests === 0 ? 0 : (request + 1) / plan.requests
        milestones.push({ sequence, minute, type: event.type, branchId, position })
        const branch = branchId === null ? undefined : building.get(branchId)
        if (event.type === 'OUTAGE_STARTED') outageStart = sequence
        if (event.type === 'OUTAGE_ENDED') outageEnd = sequence
        if (branch && event.type === 'BRANCH_ISOLATED') branch.isolatedAt = sequence
        if (branch && event.type === 'RESOURCE_WARNING') branch.warningAt = sequence
        if (branch && event.type === 'ALLOCATION_EXHAUSTED') branch.exhaustedAt = sequence
      }
    }
    if (sequence < outageEnd) {
      if (request >= 0) requestEnd[request] = sequence
      else introEnd = sequence
    }
  }

  return {
    ids,
    branches: Object.fromEntries(ids.map(id => {
      const { confirmedAt, waitlistedAt, requestIndex, requestConfirmed, isolatedAt, warningAt, exhaustedAt } =
        building.get(id)!
      return [id, {
        allocation: plan.allocation[id]!, confirmedAt, waitlistedAt, requestIndex, requestConfirmed,
        isolatedAt, warningAt, exhaustedAt,
      }]
    })),
    allocation: plan.allocation,
    allocated: plan.allocated,
    reserve: plan.reserve,
    durationMinutes,
    requestCount: plan.requests,
    requestEnd, outageStart, introEnd, outageEnd,
    lastSequence: plan.timeline.length,
    milestones,
  }
}

/** Count of ascending values that are at or below the cursor. */
export function countThrough(sequences: Uint32Array, cursor: number): number {
  let low = 0
  let high = sequences.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (sequences[middle]! <= cursor) low = middle + 1
    else high = middle
  }
  return low
}

export function branchFrame(track: Track, id: string, cursor: number): BranchFrame {
  const branch = track.branches[id]!
  const confirmed = countThrough(branch.confirmedAt, cursor)
  const link: LinkState = cursor >= branch.isolatedAt && cursor < track.outageEnd ? 'isolated' : 'connected'
  const status: BranchStatus = link === 'connected' ? link
    : cursor >= branch.exhaustedAt ? 'exhausted'
      : cursor >= branch.warningAt ? 'warning' : link
  return {
    link, status, allocation: branch.allocation, confirmed,
    remaining: branch.allocation - confirmed,
    waitlisted: countThrough(branch.waitlistedAt, cursor),
  }
}

export function totalsFrame(track: Track, cursor: number): TotalsFrame {
  let confirmed = 0
  let waitlisted = 0
  for (const id of track.ids) {
    const branch = track.branches[id]!
    confirmed += countThrough(branch.confirmedAt, cursor)
    waitlisted += countThrough(branch.waitlistedAt, cursor)
  }
  const requests = confirmed + waitlisted
  return {
    requests, confirmed, waitlisted,
    remaining: track.allocated - confirmed,
    fulfillmentPercent: requests === 0 ? null : confirmed * 100 / requests,
  }
}

/** What the central server still knows about a branch: the state from the last contact. */
export function serverFrame(frame: BranchFrame): BranchFrame {
  if (frame.link !== 'isolated') return frame
  return { ...frame, status: 'stale', remaining: frame.allocation, confirmed: 0, waitlisted: 0 }
}

/** A branch at rest before any outage. */
export function restingFrame(allocation: number, link: LinkState = 'connected'): BranchFrame {
  return { link, status: link, allocation, remaining: allocation, confirmed: 0, waitlisted: 0 }
}
