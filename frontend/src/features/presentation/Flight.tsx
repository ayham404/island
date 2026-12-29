import { ArrowRight, Check, CloudOff, Plane, Server, TicketCheck, WifiOff } from 'lucide-react'
import { IslandMark } from '../../components/brand/IslandMark'
import { SeatMap } from '../last-seat/SeatMap'
import { lastSeatStory } from '../last-seat/story'
import type { Desk, LastSeatView } from '../last-seat/types'

const flights = { A: lastSeatStory('A'), B: lastSeatStory('B') }

export function Brand() {
  return <div className="story-brand"><IslandMark /><b className="display">ISLAND</b></div>
}

export function Pass({ unsafe = false, confirmed = false }: { unsafe?: boolean; confirmed?: boolean }) {
  const { flight, lastSeat } = flights.A.ready
  return (
    <div className="story-pass" data-unsafe={unsafe || undefined} data-confirmed={confirmed || undefined}>
      <div>
        <b><Plane /> {flight.number}</b>
        <span>{flight.from.code} <ArrowRight /> {flight.to.code}</span>
        <small>{unsafe ? 'Unsafe example' : confirmed ? 'Confirmed' : 'Permission to book'}</small>
      </div>
      <strong className="display">{lastSeat}</strong>
    </div>
  )
}

// Original counter illustration. Each customer has a different silhouette and bag.
function BookingDesk({ desk, disconnected }: { desk: Desk; disconnected: boolean }) {
  const first = desk === 'A'
  return (
    <svg className="story-desk" viewBox="0 0 240 185" aria-hidden="true">
      <ellipse cx="123" cy="171" rx="110" ry="8" fill="#132c35" />
      <path d="M104 98H219V167H104Z" fill="#163641" stroke="#436973" strokeWidth="2" />
      <path d="M112 111H211V160H112Z" fill="#102630" />
      <path d="M98 92H226V102H98Z" fill="#517982" />
      <rect x="143" y="45" width="66" height="41" rx="4" fill="#0b1c24" stroke="#64949b" strokeWidth="3" />
      <path d="M176 86V92M161 92H191" stroke="#81a6af" strokeWidth="4" />
      <g fill="none" stroke={disconnected ? '#ffb054' : '#50e3c2'} strokeWidth="3" strokeLinecap="round">
        <path d="M161 64q15 -13 30 0M167 69q9 -8 18 0M175 74h2" />
        {disconnected && <path d="M161 51L191 80" />}
      </g>
      <path d="M48 118l-4 48h12l9 -35 7 35h13l-4 -51Z" fill="#395665" />
      <path d="M40 170l5 -8h12l1 9H40ZM72 162h12l8 7v2H72Z" fill="#d4e7e9" />
      <path d="M48 53Q34 63 42 112L43 125H86L81 67L69 51Z" fill={first ? '#45b9aa' : '#879bbb'} />
      <path d="M72 61l14 23 27 -8 4 10 -37 13 -21 -25Z" fill={first ? '#288c87' : '#5f779d'} />
      <path d="M111 78q10 -9 15 -2l-1 6 -10 4Z" fill="#e6af82" />
      <path d="M58 42v12l12 6 6 -15" fill="#c68e68" />
      <path d="M53 20Q59 7 79 17L85 31L90 35L84 39Q84 55 70 50L56 42Z" fill="#e6af82" />
      {first ? <path d="M51 44Q35 22 52 10Q64 1 85 13L82 22Q70 19 66 32L60 30L60 44Z" fill="#2b4254" />
        : <path d="M60 44L48 64L39 61Q42 53 44 26Q45 4 68 5Q83 5 86 19Q65 21 63 37Z" fill="#374e65" />}
      <path d="M28 122V101h18v20" stroke="#839ba1" strokeWidth="3" fill="none" />
      <rect x="17" y="119" width="34" height="47" rx="6" fill={first ? '#bf8757' : '#30686f'} />
      <path d="M27 128v28M40 128v28" stroke="#071116" opacity=".35" strokeWidth="3" />
      <circle cx="23" cy="168" r="4" fill="#72959d" /><circle cx="45" cy="168" r="4" fill="#72959d" />
    </svg>
  )
}

function DeskView({ desk, view }: { desk: Desk; view: LastSeatView }) {
  const request = view.requests.find(item => item.desk === desk)
  const outcome = request?.outcome
  return (
    <section aria-label={`Desk ${desk}`} className="story-customer" data-outcome={outcome ?? undefined}>
      <BookingDesk desk={desk} disconnected={view.link === 'offline'} />
      <h3 className="display">Desk {desk}</h3>
      <span>{request ? request.order === 1 ? 'Asked first' : 'Asked second' : `Requests ${view.lastSeat}`}</span>
      {request && <div className="story-result" key={outcome}>
        <b className="display">{outcome === 'confirmed' ? 'BOOKING CONFIRMED' : outcome === 'waitlisted' ? 'WAITING LIST' : 'Checking seat…'}</b>
        {outcome && <p>This desk {outcome === 'confirmed' ? 'has permission to confirm' : 'cannot promise'} {view.lastSeat}.</p>}
      </div>}
    </section>
  )
}

export function Flight({ owner, beat, decision = false }: { owner: Desk; beat: number; decision?: boolean }) {
  const story = flights[owner]
  const moments = [story['first-asks'], story['first-result'], story['second-asks'], story['second-result']]
  const view = decision ? moments[Math.min(beat, 3)]! : story.ready
  const report = story.reconciled.report!
  const results = [[report.confirmed, 'confirmed booking'], [report.waitlisted, 'waiting customer'], [report.doubleBookings, 'double bookings']] as const
  return (
    <div className="story-flight" data-decision={decision || undefined}>
      <DeskView desk="A" view={view} />
      <div className="story-cabin">
        <div className="story-route"><b>{view.flight.number}</b> {view.flight.from.city} <ArrowRight /> {view.flight.to.city}</div>
        <svg viewBox="165 35 624 286" role="img" aria-label="IS-101 seat map">
          <SeatMap seats={view.seats} columns={view.flight.columns} lastSeat={view.lastSeat} />
        </svg>
        {!decision && <p>{view.seats.filter(seat => seat.state === 'booked').length} booked · {view.seats.length} seats</p>}
        {decision && <dl aria-label="Final result" className="story-totals">
          {results.map(([value, label], index) => <div key={label} data-show={beat >= index + 4}>
            <dd className="display">{value}</dd><dt>{label}</dt>
          </div>)}
        </dl>}
      </div>
      <DeskView desk="B" view={view} />
    </div>
  )
}

export function Dilemma({ beat }: { beat: number }) {
  return (
    <div className="story-dilemma">
      <div className="story-wire" data-cut={beat > 0}>
        <b>Desk A</b><i /><span>{beat ? <CloudOff /> : <Server />}{beat ? 'Server unavailable' : 'Central server'}</span><i /><b>Desk B</b>
      </div>
      <div className="story-options" data-show={beat > 0}>
        <section>
          <h3 className="display">STOP BOOKING</h3>
          <p>A customer may leave.</p>
          <div className="story-closed"><BookingDesk desk="A" disconnected /><WifiOff /></div>
        </section>
        <section data-show={beat > 1}>
          <h3 className="display">KEEP BOOKING WITHOUT COORDINATION</h3>
          <p>The same seat could be promised twice.</p>
          <div className="story-copies"><Pass unsafe /><Pass unsafe /></div>
        </section>
      </div>
    </div>
  )
}

export function Permission({ owner, beat }: { owner: Desk; beat: number }) {
  return (
    <div className="story-permission" data-owner={owner} data-beat={beat}>
      <Brand />
      <div className="story-grant">
        <div><Server /> Central server</div>
        <div><TicketCheck /> Desk {owner}</div>
        <div className="story-single"><Pass /></div>
      </div>
      <p>{beat < 2 ? 'The server assigns a single ticket before the outage.' : <><Check /> Desk {owner} alone can confirm 6C.</>}</p>
    </div>
  )
}

export function Closing({ beat }: { beat: number }) {
  return (
    <div className="story-close" data-logo={beat > 0}>
      <Pass confirmed />
      <div>
        <h1 className="display">The connection dropped.<br />The booking didn’t.</h1>
        {beat > 0 && <><Brand /><p>Business continues when the network doesn’t.</p></>}
      </div>
    </div>
  )
}
