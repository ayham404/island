import { consumeRight, processBooking, type BookingState, type ResourceRight } from '../../domain'
import type { Desk, FlightInfo, LastSeatDriver, LastSeatLink, LastSeatView, Seat } from './types'

/*
 * A deterministic preview for the presentation. It holds no storage and sends nothing.
 * Every outcome comes from the shared booking rule in src/domain. This file only
 * prepares the flight and decides when to ask.
 */

const flight: FlightInfo = {
  number: 'IS-101',
  from: { city: 'Amman', code: 'AMM' },
  to: { city: 'Aqaba', code: 'AQJ' },
  rows: 8,
  columns: ['A', 'B', 'C', 'D'],
}
const lastSeat = '6C'
const resource = { resourceId: 'preview-IS-101', capacity: flight.rows * flight.columns.length }

const seatPlan = Array.from({ length: resource.capacity }, (_, index) => {
  const row = Math.floor(index / flight.columns.length) + 1
  const column = flight.columns[index % flight.columns.length]!
  return { label: `${row}${column}`, row, column, rightId: String(index + 1).padStart(2, '0') }
})

interface Run {
  readonly owner: Desk
  readonly link: LastSeatLink
  readonly booking: BookingState
  readonly asking: Desk | null
  readonly asked: readonly Desk[]
  /** The server's copy. It learns about the outage only after the connection returns. */
  readonly ledger: BookingState | null
}

const requestId = (order: number) => `preview-request-${order}`
const request = (desk: Desk, order: number) => ({
  eventId: requestId(order), resourceId: resource.resourceId, ownerId: desk, requestedAt: order,
})

/** 31 seats are already sold. The last one belongs to exactly one desk. */
export function createRun(owner: Desk): Run {
  const rights = seatPlan.map(({ label, rightId }, index): ResourceRight => {
    const right: ResourceRight = {
      resourceId: resource.resourceId, rightId, generation: 1, state: 'allocated', consumedBy: null,
      ownerId: label === lastSeat ? owner : index % 2 === 0 ? 'A' : 'B',
    }
    return label === lastSeat ? right : consumeRight(right, {
      eventId: `manifest-${rightId}`, resourceId: right.resourceId, ownerId: right.ownerId!, requestedAt: 0,
    })
  })
  return { owner, link: 'connected', booking: { resource, rights, operations: new Map() }, asking: null, asked: [], ledger: null }
}

export const disconnect = (run: Run): Run => ({ ...run, link: 'offline' })

export function ask(run: Run, desk: Desk): Run {
  if (run.asking) return run
  return { ...run, asking: desk, asked: [...run.asked, desk] }
}

export function decide(run: Run): Run {
  if (!run.asking) return run
  const { state } = processBooking(run.booking, request(run.asking, run.asked.length))
  return { ...run, booking: state, asking: null }
}

export const reconnect = (run: Run): Run => ({ ...run, link: 'synchronizing' })

/** Deliver every local decision to a separate ledger that started from the same manifest. */
export function reconcile(run: Run): Run {
  let ledger = createRun(run.owner).booking
  for (const [index, desk] of run.asked.entries()) ledger = processBooking(ledger, request(desk, index + 1)).state
  return { ...run, link: 'reconciled', ledger }
}

export function toView(run: Run): LastSeatView {
  const consumed = new Set(run.booking.rights.filter(right => right.state === 'consumed').map(right => right.rightId))
  const seats = seatPlan.map(({ label, row, column, rightId }): Seat => ({
    label, row, column, state: !consumed.has(rightId) ? 'open' : label === lastSeat ? 'sold' : 'booked',
  }))
  const operations = run.ledger && [...run.ledger.operations.values()]
  const confirmed = operations?.filter(operation => operation.outcome === 'confirmed') ?? []
  return {
    flight, lastSeat, seats, owner: run.owner, link: run.link,
    requests: run.asked.map((desk, index) => ({
      desk, order: index + 1, outcome: run.booking.operations.get(requestId(index + 1))?.outcome ?? null,
    })),
    report: operations && {
      confirmed: confirmed.length,
      waitlisted: operations.length - confirmed.length,
      doubleBookings: confirmed.length - new Set(confirmed.map(operation => operation.rightId)).size,
    },
  }
}

const decisionMs = 900
const deliveryMs = 1600

export function createPreviewDriver(owner: Desk = 'A', wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))): LastSeatDriver {
  let run = createRun(owner)
  let view = toView(run)
  let generation = 0
  const listeners = new Set<() => void>()
  const set = (next: Run) => {
    run = next
    view = toView(run)
    for (const listener of [...listeners]) listener()
  }
  /** Finish a change after a pause, unless the run was reset meanwhile. */
  const later = async (ms: number, change: (run: Run) => Run) => {
    const started = generation
    await wait(ms)
    if (started === generation) set(change(run))
  }
  return {
    source: 'preview',
    getView: () => view,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async reset(next) {
      generation++
      set(createRun(next))
    },
    async disconnect() {
      if (run.link === 'connected') set(disconnect(run))
    },
    async request(desk) {
      if (run.asking || run.asked.includes(desk) || run.link !== 'offline') return
      set(ask(run, desk))
      await later(decisionMs, decide)
    },
    async reconnect() {
      if (run.link !== 'offline' || run.asking) return
      set(reconnect(run))
      await later(deliveryMs, reconcile)
    },
    dispose() {
      generation++
      listeners.clear()
    },
  }
}
