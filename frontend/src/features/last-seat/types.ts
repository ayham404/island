export type Desk = 'A' | 'B'
export const desks: readonly Desk[] = ['A', 'B']
export type LastSeatLink = 'connected' | 'offline' | 'synchronizing' | 'reconciled'

export interface FlightInfo {
  readonly number: string
  readonly from: { readonly city: string; readonly code: string }
  readonly to: { readonly city: string; readonly code: string }
  readonly rows: number
  readonly columns: readonly string[]
}

export interface Seat {
  readonly label: string
  readonly row: number
  readonly column: string
  /** `sold` is the last seat after a confirmation in this run. */
  readonly state: 'booked' | 'open' | 'sold'
}

export interface SeatRequest {
  readonly desk: Desk
  /** Arrival order across both desks, starting at one. */
  readonly order: number
  /** Null while the desk is still deciding. */
  readonly outcome: 'confirmed' | 'waitlisted' | null
}

export interface LastSeatReport {
  readonly confirmed: number
  readonly waitlisted: number
  readonly doubleBookings: number
}

/** Everything the stage draws. A live controller and the preview produce the same shape. */
export interface LastSeatView {
  readonly flight: FlightInfo
  readonly lastSeat: string
  readonly seats: readonly Seat[]
  /** The desk that received the right to sell the last seat before the outage. */
  readonly owner: Desk
  readonly link: LastSeatLink
  readonly requests: readonly SeatRequest[]
  /** Present only after both desks have reported to the server. */
  readonly report: LastSeatReport | null
}

/**
 * The boundary for Codex's Last Seat controller. Method names follow `LastSeatController`
 * in types/experience.ts (Phase 06). One live controller drives one terminal, so a live
 * implementation of this interface combines the reports of two terminals.
 */
export interface LastSeatDriver {
  readonly source: 'preview' | 'live'
  getView(): LastSeatView
  subscribe(listener: () => void): () => void
  /** Start a new run and give the last seat to one desk while both are connected. */
  reset(owner: Desk): Promise<void>
  disconnect(): Promise<void>
  request(desk: Desk): Promise<void>
  reconnect(): Promise<void>
  dispose(): void
}
