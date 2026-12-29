import type { ReactNode } from 'react'
import { hexPath } from '../../components/network/lattice'
import { StatusGlyph } from '../../components/network/StatusGlyph'
import type { LinkState } from '../playback/track'
import { useNarrow } from '../../utils/media'
import { cabin, SeatMap, seatPosition } from './SeatMap'
import { desks, type Desk, type LastSeatLink, type LastSeatView } from './types'

interface Point { readonly x: number; readonly y: number }

interface Geometry {
  readonly viewBox: string
  readonly server: Point & { readonly width: number; readonly height: number }
  readonly desks: Readonly<Record<Desk, Point>>
  readonly plane: { readonly x: number; readonly y: number; readonly scale: number }
}

const wide: Geometry = {
  viewBox: '0 0 940 316',
  server: { x: 470, y: 24, width: 232, height: 44 },
  desks: { A: { x: 96, y: 178 }, B: { x: 844, y: 178 } },
  plane: { x: 0, y: 0, scale: 1 },
}
const narrow: Geometry = {
  viewBox: '0 0 400 408',
  server: { x: 200, y: 24, width: 176, height: 42 },
  desks: { A: { x: 92, y: 132 }, B: { x: 308, y: 132 } },
  plane: { x: 14 - 184 * 0.63, y: 312 - 178 * 0.63, scale: 0.63 },
}

const token = 38
const spacing = token * Math.sqrt(3)
const shore = 66

const cableLink: Readonly<Record<LastSeatLink, LinkState>> = {
  connected: 'connected', offline: 'isolated', synchronizing: 'synchronizing', reconciled: 'recovered',
}

function cable({ server, desks }: Geometry, desk: Desk) {
  const { x, y } = desks[desk]
  const side = desk === 'A' ? -1 : 1
  const end = y - shore
  const middle = (server.y + 18 + end) / 2 + 4
  const start = `M${server.x + side * server.width / 2} ${server.y}L${x - side * 12} ${server.y}L${x} ${server.y + 20}`
  return {
    trunk: `${start}L${x} ${middle - 12}`,
    bridge: `M${x} ${middle - 12}L${x} ${middle + 12}`,
    stub: `M${x} ${middle + 12}L${x} ${end}`,
    full: `${start}L${x} ${end}`,
    caps: [`M${x - 8} ${middle - 12}h16`, `M${x - 8} ${middle + 12}h16`] as const,
  }
}

/** The right to sell the last seat, drawn from the desk that holds it along the aisle. */
function holdPath(geometry: Geometry, view: LastSeatView, stacked: boolean): string {
  const seat = view.seats.find(item => item.label === view.lastSeat)!
  const at = seatPosition(seat, view.flight.columns)
  const { plane } = geometry
  const x = plane.x + (at.x + cabin.seat / 2) * plane.scale
  const aisle = plane.y + cabin.middle * plane.scale
  const seatEdge = plane.y + (at.y < cabin.middle ? at.y + cabin.seat : at.y) * plane.scale
  const { x: deskX, y: deskY } = geometry.desks[view.owner]
  const side = view.owner === 'A' ? -1 : 1
  const start = stacked
    ? `M${deskX + side * token} ${deskY}H${view.owner === 'A' ? 5 : 395}V${aisle}`
    : `M${deskX - side * token} ${deskY}`
  return `${start}H${x}V${seatEdge}`
}

const outcomeLabels = { confirmed: 'Confirmed', waitlisted: 'Waitlisted' } as const
const ordinals = ['', 'First', 'Second'] as const

function DeskNote({ view, desk }: { view: LastSeatView; desk: Desk }) {
  const request = view.requests.find(item => item.desk === desk)
  const holds = view.owner === desk
  const offline = view.link === 'offline'
  return (
    <section className="desk-note" aria-label={`Desk ${desk}`} data-desk={desk}>
      <h3 className="display desk-name">Desk {desk}</h3>
      <p className="desk-link" data-offline={offline || undefined}>
        <StatusGlyph status={offline ? 'isolated' : view.link === 'synchronizing' ? 'synchronizing' : 'connected'} />
        {offline ? 'Offline' : view.link === 'synchronizing' ? 'Reporting back' : 'Connected'}
      </p>
      <p className="desk-hold">{holds ? <>Holds the right to sell <b>{view.lastSeat}</b></> : <>Has no right to sell {view.lastSeat}</>}</p>
      <p className="desk-outcome" data-outcome={request ? request.outcome ?? 'asking' : 'idle'} aria-live="polite">
        {request && (request.outcome
          ? <><span className="display">{outcomeLabels[request.outcome]}</span><small>Asked {ordinals[request.order]!.toLowerCase()}</small></>
          : <span className="desk-asking">{ordinals[request.order]} customer asks…</span>)}
      </p>
    </section>
  )
}

interface LastSeatStageProps {
  readonly view: LastSeatView
  /** Shown under the aircraft in place of the flight details. */
  readonly children?: ReactNode
}

export function LastSeatStage({ view, children }: LastSeatStageProps) {
  const stacked = useNarrow()
  const geometry = stacked ? narrow : wide
  const { server, plane } = geometry
  const { flight, seats, owner, link, lastSeat, report } = view
  const down = link === 'offline'
  const sold = view.requests.some(request => request.outcome === 'confirmed')
  const inset = server.height / 2 / Math.sqrt(3)
  const left = server.x - server.width / 2
  const booked = seats.filter(seat => seat.state !== 'open').length
  return (
    <div className="last-seat" data-link={link} role="group" aria-label={`Flight ${flight.number}, seat ${lastSeat}`}>
      <svg viewBox={geometry.viewBox} className="last-seat-scene" aria-hidden="true">
        {desks.map(desk => {
          const { trunk, bridge, stub, full, caps } = cable(geometry, desk)
          return (
            <g key={desk} className="cable" data-link={cableLink[link]}>
              <path d={trunk} className="cable-line" data-part="trunk" />
              <path d={bridge} className="cable-line" data-part="bridge" />
              <path d={stub} className="cable-line" data-part="stub" />
              <path d={full} className="cable-flow" />
              <path d={caps[0]} className="cable-cap" data-part="trunk" />
              <path d={caps[1]} className="cable-cap" data-part="stub" />
            </g>
          )
        })}
        <g className="central" data-down={down || undefined}>
          <path d={`M${left + inset} ${server.y - server.height / 2}H${left + server.width - inset}L${left + server.width} ${server.y}L${left + server.width - inset} ${server.y + server.height / 2}H${left + inset}L${left} ${server.y}Z`} />
          <text x={server.x} y={server.y} dy="0.35em">{down ? 'Server unreachable' : 'Central server'}</text>
        </g>
        <g transform={`translate(${plane.x} ${plane.y}) scale(${plane.scale})`}>
          <SeatMap seats={seats} columns={flight.columns} lastSeat={lastSeat} />
        </g>
        <path key={owner} d={holdPath(geometry, view, stacked)} className="hold" data-sold={sold || undefined} pathLength={1} />
        {desks.map(desk => {
          const { x, y } = geometry.desks[desk]
          const request = view.requests.find(item => item.desk === desk)
          const side = desk === 'A' ? -1 : 1
          const holds = owner === desk
          return (
            <g key={desk} transform={`translate(${x} ${y})`} className="desk-island" data-offline={down || undefined}>
              <path d={hexPath(spacing, shore / token)} className="desk-shore" data-level="1" />
              <path d={hexPath(spacing, 1.34)} className="desk-shore" data-level="2" />
              {down && <path d={hexPath(spacing, 1.34)} className="desk-ripple" />}
              <path d={hexPath(spacing)} className="desk-token" data-state={!holds ? 'none' : sold ? 'sold' : 'held'} />
              {holds && <text className="desk-token-label" data-sold={sold || undefined} dy="0.36em">{lastSeat}</text>}
              {request && (
                <g className="customer" data-outcome={request.outcome ?? 'asking'} style={{ '--from': `${side * 58}px`, '--wait': `${side * (shore + 13)}px` } as React.CSSProperties}>
                  <path d={hexPath(30)} />
                  <text dy="0.36em">{request.order}</text>
                </g>
              )}
            </g>
          )
        })}
      </svg>
      <div className="last-seat-notes">
        <DeskNote view={view} desk="A" />
        <div className="last-seat-middle">
          {report ? (
            <dl className="last-seat-report" aria-label="Final result">
              <div><dd data-tone="confirmed">{report.confirmed}</dd><dt>new confirmation</dt></div>
              <div><dd data-tone="waitlisted">{report.waitlisted}</dd><dt>waitlisted request</dt></div>
              <div><dd>{report.doubleBookings}</dd><dt>double bookings</dt></div>
            </dl>
          ) : (
            <p className="last-seat-flight"><b>{flight.number}</b><span>{flight.from.city} to {flight.to.city}</span><span>{booked} of {seats.length} seats sold</span></p>
          )}
          {children}
        </div>
        <DeskNote view={view} desk="B" />
      </div>
    </div>
  )
}
