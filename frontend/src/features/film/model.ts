/**
 * Everything the film shows that can be counted comes from the ISLAND engine:
 * the request order, each booking decision, the waiting customers and the
 * effect of moving tickets. The film adds only timing and placement.
 */
import { landCells, offshoreCells, type Cell } from '../../components/network/lattice'
import { generateSyntheticRights, processBooking, type BookingState } from '../../domain'
import { simulationService } from '../../services/simulation'
import { scenarioPresets, type PlanResult } from '../../simulation'
import { cue } from './timeline'
import type { Point } from './motion'

export const input = scenarioPresets.unexpectedRush.input
export const comparison = simulationService.compareStrategies(input)
export const baseline = comparison.baseline
export const better = comparison.recommended

export const branches = (input.branches ?? []).map((branch, index) => ({ ...branch, index }))
export type BranchId = string

export interface Decision {
  /** Zero-based position in the shared request stream. */
  readonly index: number
  readonly branchId: BranchId
  readonly confirmed: boolean
  readonly minute: number
}

function decisions(plan: PlanResult): readonly Decision[] {
  const rows: Decision[] = []
  for (const event of plan.timeline) {
    if (event.type === 'BOOKING_CONFIRMED' || event.type === 'BOOKING_WAITLISTED') {
      rows.push({ index: rows.length, branchId: event.branchId, confirmed: event.type === 'BOOKING_CONFIRMED', minute: event.minute })
    }
  }
  return rows
}

export const baselineDecisions = decisions(baseline)
export const betterDecisions = decisions(better)

/**
 * The live outage in the first chapter ends soon after the first branch sells out:
 * the request stream up to Amman's third waiting customer.
 */
export const outagePrefix: readonly Decision[] = (() => {
  const waiting = baselineDecisions.filter(row => !row.confirmed)
  return baselineDecisions.slice(0, waiting[2]!.index + 1)
})()

/**
 * Delivery after the outage, using the shared booking rule on a separate ledger.
 * One saved operation is delivered twice, as after a lost acknowledgement.
 */
export const delivery = (() => {
  const resource = { resourceId: 'film-ledger', capacity: input.capacity }
  let ledger: BookingState = { resource, rights: generateSyntheticRights(resource, baseline.allocation), operations: new Map() }
  const irbid = outagePrefix.filter(row => row.branchId === 'irbid' && row.confirmed)
  const repeated = irbid[Math.floor(irbid.length * 0.6)]!
  let confirmed = 0
  let waitlisted = 0
  let duplicates = 0
  for (const row of [...outagePrefix, repeated]) {
    const result = processBooking(ledger, {
      eventId: `request-${row.index + 1}`, resourceId: resource.resourceId, ownerId: row.branchId, requestedAt: row.minute,
    })
    ledger = result.state
    if (result.duplicate) duplicates++
    else if (result.operation.outcome === 'confirmed') confirmed++
    else waitlisted++
  }
  const consumed = ledger.rights.filter(right => right.state === 'consumed').length
  return { records: outagePrefix.length, confirmed, waitlisted, duplicates, duplicateBookings: consumed - confirmed, repeated }
})()

/** The headline results of the two simulated plans. */
export const results = {
  waiting: baseline.waitlisted,
  unused: baseline.unused,
  before: baseline.completed,
  after: better.completed,
  gain: comparison.difference.completed,
  customers: baseline.requests,
  tickets: input.capacity,
} as const

// Layout, in 1920 × 1080 stage pixels.
export const SPACING = 24
export const server: Point = [960, 420]
export const centers: Readonly<Record<BranchId, Point>> = { amman: [540, 760], irbid: [960, 760], aqaba: [1380, 760] }
const queueDirection: Readonly<Record<BranchId, number>> = { amman: Math.PI * 0.92, irbid: Math.PI / 2, aqaba: 0 }

/** Each branch draws its cells from one ordered lattice, center outward. */
const largest = Object.fromEntries(branches.map(({ id }) => [id, Math.max(baseline.allocation[id]!, better.allocation[id]!)]))
export const lattice: Readonly<Record<BranchId, readonly Cell[]>> = Object.fromEntries(
  branches.map(({ id, index }) => [id, landCells(index, largest[id]!)]),
)
export const queue: Readonly<Record<BranchId, readonly Cell[]>> = Object.fromEntries(branches.map(({ id, index }) => {
  const land = lattice[id]!.slice(0, baseline.allocation[id]!)
  return [id, offshoreCells(index, land, Math.max(1, baseline.byBranch[id]!.waitlisted), queueDirection[id]!)]
}))

export function cellPoint(branchId: BranchId, cell: Cell): Point {
  const [x, y] = centers[branchId]!
  return [x + cell.x * SPACING, y + cell.y * SPACING]
}

/** Spread items evenly through a window, ending exactly at its close. */
function evenly(count: number, [start, end]: readonly [number, number], index: number) {
  return count <= 1 ? start : start + (end - start) * index / (count - 1)
}

export interface Arrival extends Decision {
  /** When the customer reaches the branch and the decision shows. */
  readonly at: number
  /** Cell index on land for a booking, or in the queue for a waiting customer. */
  readonly slot: number
}

function schedule(rows: readonly Decision[], window: readonly [number, number]): readonly Arrival[] {
  const booked = new Map<BranchId, number>()
  const waiting = new Map<BranchId, number>()
  return rows.map((row, i) => {
    const counter = row.confirmed ? booked : waiting
    const slot = counter.get(row.branchId) ?? 0
    counter.set(row.branchId, slot + 1)
    return { ...row, at: evenly(rows.length, window, i), slot }
  })
}

export const liveArrivals = schedule(outagePrefix, cue.sell)
export const testArrivals = schedule(baselineDecisions, cue.simSell)
export const replayArrivals = schedule(betterDecisions, cue.replay)

/** Unused tickets after the test sit on the outer coast of Irbid and Aqaba. They move to Amman. */
export const moves = (() => {
  const sources: { branchId: BranchId; index: number }[] = []
  for (const { id } of branches) {
    for (let index = baseline.allocation[id]! - 1; index >= better.allocation[id]!; index--) sources.push({ branchId: id, index })
  }
  sources.sort((a, b) => (a.branchId === 'irbid' ? 0 : 1) - (b.branchId === 'irbid' ? 0 : 1))
  const receiver = branches.find(({ id }) => better.allocation[id]! > baseline.allocation[id]!)!.id
  const [start, end] = cue.move
  const travel = 0.85
  return sources.map((source, i) => ({
    ...source, receiver, target: baseline.allocation[receiver]! + i,
    depart: start + (end - start - travel) * i / Math.max(1, sources.length - 1), travel,
  }))
})()

/** Customers who visit before the outage, and who wait at closed branches without ISLAND. */
export const traffic: Readonly<Record<BranchId, readonly number[]>> = { amman: [0.4, 1.15, 1.9], irbid: [0.7, 1.55], aqaba: [1.05] }
export const stranded: Readonly<Record<BranchId, readonly number[]>> = {
  amman: [3.9, 4.35, 4.8, 5.25, 5.7, 6.15], irbid: [4.2, 5.1, 6.0], aqaba: [4.75],
}

/** How many of the branch's records the server has received at time t. */
export function syncedRecords(branchId: BranchId, t: number): { sent: number; total: number } {
  const rows = outagePrefix.filter(row => row.branchId === branchId)
  let sent = 0
  rows.forEach((_, j) => { if (syncArrival(j, rows.length) <= t) sent++ })
  return { sent, total: rows.length }
}

export const PULSE_TRAVEL = 0.42
export function syncDeparture(j: number, total: number) {
  return evenly(total, [cue.sync[0], cue.sync[1] - PULSE_TRAVEL], j)
}
export function syncArrival(j: number, total: number) {
  return syncDeparture(j, total) + PULSE_TRAVEL
}
