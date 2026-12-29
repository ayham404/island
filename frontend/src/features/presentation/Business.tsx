import { ArrowRight, CalendarDays, CloudOff, Plane, Server, Ticket, Wifi, WifiOff } from 'lucide-react'
import { IslandField } from '../../components/network/IslandField'
import { extentOf, hexPath, landCells, offshoreCells } from '../../components/network/lattice'
import { branchNames } from '../crash-test/narrate'
import { readinessInput } from '../readiness/scenarios'
import { RescueStage } from '../smart-rescue/RescueStage'
import { baselineFrames, betterFrames, crash, deliveryFrames, recovery, refused, rescue, strategies } from './story'

const branches = [...branchNames(readinessInput)]
const { baseline, recommended, difference } = crash
const labels = ['Available ticket', 'Confirmed booking', 'Waiting customer']
const states = ['free', 'used', 'waiting']

export function Legend({ beat }: { beat: number }) {
  return (
    <div className="story-legend">
      <div className="story-morph">
        <Ticket />
        <ArrowRight />
        <svg viewBox="-170 -145 340 290" aria-hidden="true">
          <IslandField seed={0} allocation={beat ? 20 : 1} confirmed={beat > 1 ? 10 : 0} waitlisted={beat > 2 ? 4 : 0}
            spacing={30} unit={1} offshoreDirection={0} tone="steady" />
        </svg>
      </div>
      <div className="story-key">
        {labels.map((label, index) => <div key={label} data-show={beat > index}>
          <svg viewBox="-32 -32 64 64" aria-hidden="true"><path d={hexPath(54)} className="cell" data-state={states[index]} /></svg>
          <span>One {label.toLowerCase()}</span>
        </div>)}
      </div>
    </div>
  )
}

export function Booths({ beat, localLink, transfer }: { beat: number; localLink: boolean; transfer: boolean }) {
  const view = !localLink ? refused : rescue[transfer ? beat : 0]!
  const { receiver, step } = view
  const done = step === 'served' && receiver.waiting === 0
  const notes = {
    waiting: 'Two booths at the same event.',
    selected: `Desk B selects ${receiver.waiting} unused tickets.`,
    reserved: 'Desk B sets them aside. Nobody can sell them in transit.',
    sending: 'The tickets move over the local connection.',
    received: 'Desk A receives the tickets and can now serve the queue.',
    served: `${receiver.served} more served · ${receiver.waiting} still waiting`,
    refused: 'Transfers paused to prevent double bookings.',
  }
  const headline = !localLink ? 'No local connection.' : !transfer ? 'Why are customers waiting while tickets are available?'
    : done ? `${receiver.served} more customers served.` : 'Smart Rescue'
  return (
    <>
      <header className="story-header" data-tone={done ? 'success' : !localLink ? 'warning' : undefined}>
        <h1 className="display">{headline}</h1>
        <p>{done ? `Desk B moved ${receiver.served} tickets to Desk A over the local connection.` : notes[step]}</p>
      </header>
      <div className="story-links">
        <span><CloudOff />Internet disconnected</span>
        <span data-ok={localLink}>{localLink ? <Wifi /> : <WifiOff />}Local connection {localLink ? 'available' : 'unavailable'}</span>
      </div>
      <div className="fit"><RescueStage view={view} guided /></div>
    </>
  )
}

function BranchIsland({ index, id, improved, served, waiting }: {
  index: number; id: string; improved: boolean; served: number; waiting: number
}) {
  const plan = improved ? recommended : baseline
  const tickets = plan.allocation[id]!
  const land = landCells(index, tickets)
  const queue = offshoreCells(index, land, plan.byBranch[id]!.waitlisted, 0)
  const { left, right, top, bottom } = extentOf([land, queue])
  const box = [-(left + 3) * 24, -(top + 3) * 24, (left + right + 6) * 24, (top + bottom + 6) * 24]
  return (
    <svg viewBox={box.join(' ')} className="story-island" aria-hidden="true">
      <IslandField seed={index} spacing={24} unit={1} allocation={tickets} confirmed={served} waitlisted={waiting}
        offshoreDirection={0} tone={served === tickets ? 'exhausted' : 'isolated'} />
    </svg>
  )
}

export function Crash({ beat, improved }: { beat: number; improved: boolean }) {
  const plan = improved ? recommended : baseline
  const frames = improved ? betterFrames : baselineFrames
  const index = beat - (improved ? 2 : 4)
  const frame = frames[index]
  const done = index === frames.length - 1
  const title = improved ? 'Same tickets. Better preparation.' : 'What if we could prepare before the outage?'
  const detail = improved ? (beat < 2 ? 'Move tickets before the outage.' : 'Replay the same customers in the same order.')
    : `${plan.capacity} tickets · ${branches.length} branches · ${plan.requests} customers`
  return (
    <>
      <header className="story-header"><h1 className="display">{title}</h1><p>{detail}</p></header>
      <div className="story-branches">
        {branches.map(([id, name], i) => {
          const { served, waiting } = frame?.[id] ?? { served: 0, waiting: 0 }
          const tickets = improved && !beat ? baseline.allocation[id]! : plan.allocation[id]!
          const demand = plan.byBranch[id]!.requests
          return <section key={id} data-show={improved || beat >= i}>
            <h3 className="display">{name}</h3>
            <p>
              {improved && beat > 0 && <span className="story-before">{baseline.allocation[id]} <ArrowRight /></span>}
              <b>{tickets}</b> tickets
              {(improved || beat >= 3) && <> · <b>{demand}</b> customers</>}
            </p>
            <BranchIsland index={i} id={id} improved={improved && beat > 0} served={served} waiting={waiting} />
            <p className="story-branch-result" data-show={Boolean(frame)} data-waiting={waiting > 0}>
              {improved ? `${served} served` : waiting ? `${waiting} waiting` : `${tickets - served} unused tickets`}
            </p>
          </section>
        })}
      </div>
      <div className="story-insight" data-show={done} data-improved={improved}>
        {improved ? <>
          <p>Before <b>{baseline.completed}</b> served</p>
          <strong className="display">+{difference.completed} customers served</strong>
          <p>After <b>{recommended.completed}</b> served</p>
        </> : <>
          <strong className="display">{baseline.waitlisted} people are waiting.</strong>
          <strong className="display">{baseline.unused} tickets are sitting unused.</strong>
        </>}
      </div>
    </>
  )
}

export function Forecast({ beat }: { beat: number }) {
  const labels = { equal: 'Equal split', forecast: 'Forecast split', robust: 'Balanced plan' }
  const { equal, forecast, robust } = strategies
  const [expected, unexpected] = robust.scenarios
  return (
    <>
      <header className="story-header">
        <h1 className="display">{beat < 2 ? 'But what if our prediction is wrong?' : 'A plan for more than one possible future.'}</h1>
        <p>{branches.map(([id, name]) => <span key={id}>{name} <b>{expected!.demand[id]}</b> <ArrowRight /> <b>{unexpected!.demand[id]}</b></span>)}</p>
      </header>
      <table className="story-table" aria-label="Customers served">
        <thead><tr><th>Customers served</th><th>Expected</th><th>Unexpected</th><th>Worst result</th></tr></thead>
        <tbody>{([equal, forecast, robust] as const).map((plan, index) => {
          const name = Object.values(labels)[index]!
          const worst = Math.min(...plan.scenarios.map(s => s.confirmed))
          return <tr key={name} data-show={index < 2 || beat >= 2} data-balanced={index === 2}>
            <th>{name}</th>
            {plan.scenarios.map((row, i) => <td className="display" data-show={!i || beat > 0} key={row.name}>{row.confirmed}</td>)}
            <td className="display" data-show={beat >= 2}>{worst}</td>
          </tr>
        })}</tbody>
      </table>
      <p className="story-caption" data-show={beat > 0}>
        {beat === 1 ? `The forecast plan serves ${equal.scenarios[1]!.confirmed - forecast.scenarios[1]!.confirmed} fewer people than an equal split.`
          : `The balanced plan serves ${expected!.confirmed} customers in both tested scenarios.`}
      </p>
    </>
  )
}

export function Restored({ beat }: { beat: number }) {
  const count = deliveryFrames[Math.min(beat, 10)]!
  const completed = count.confirmed + count.waitlisted
  const done = beat >= 12 && completed === baseline.requests && count.confirmed === baseline.completed &&
    count.waitlisted === baseline.waitlisted && completed + count.duplicates === recovery.deliveries
  return (
    <>
      <header className="story-header" data-tone={done ? 'success' : undefined}>
        <h1 className="display">{done ? 'Every recorded request reconciled.' : 'Connection restored.'}</h1>
        <p>Original equal split · {branches.map(([id]) => baseline.allocation[id]).join(' / ')} tickets</p>
      </header>
      <div className="story-delivery">
        <div>{branches.map(([id, name]) => <span key={id}>{name}</span>)}</div>
        <div className="story-path" data-sending={beat > 0 && beat < 11}>
          {Array.from({ length: 3 }, (_, i) => <i key={i}><Ticket /></i>)}
        </div>
        <div><Server /> Central server</div>
      </div>
      <dl className="story-totals story-receipts">
        <div><dd className="display">{completed}</dd><dt>recorded requests</dt></div>
        <div><dd className="display">{count.confirmed}</dd><dt>confirmed bookings</dt></div>
        <div><dd className="display">{count.waitlisted}</dd><dt>waiting requests</dt></div>
        <div data-show={done}><dd className="display">{count.confirmed - baseline.completed}</dd><dt>duplicate bookings</dt></div>
      </dl>
      <p className="story-caption">{beat < 11 ? 'Saved requests return to the server.' :
        `${count.duplicates} repeated request recognized. The server counts it once.`}</p>
    </>
  )
}

export function Customers({ beat }: { beat: number }) {
  return (
    <div className="story-customers">
      <div className="story-markets">
        <div><Ticket />Event ticketing</div><div><Plane />Transportation reservations</div><div><CalendarDays />Appointment bookings</div>
      </div>
      <div className="story-proposal" data-show={beat > 0}>
        <p>First customers</p><b className="display">Event organizers with multiple ticket booths</b>
        <p>Proposed pricing</p><b className="display">Subscription per active booking location</b>
      </div>
    </div>
  )
}
