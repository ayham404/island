import { Plug, Unplug } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { IslandField } from '../components/network/IslandField'
import { cellsFor, extentOf, landCells, offshoreCells } from '../components/network/lattice'
import { StatusGlyph, statusLabels } from '../components/network/StatusGlyph'
import { Button } from '../components/ui/Button'
import { Figure } from '../components/ui/Figure'
import type { BranchStatus } from '../features/playback/track'
import {
  assignedRights, book, createPreview, formatDuration, pendingCount, previewBranches, rightsLeft, survival,
} from '../features/terminal/preview'
import { formatClock } from '../features/connectivity/connectivity'
import { formatCount, missing, plural } from '../utils/format'
import { useTerminal } from '../features/terminal/useTerminal'
import { SyncPanel } from '../features/recovery/SyncPanel'
import { summarizeSync } from '../features/recovery/sync'

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [active])
  return now
}

function RightsIsland({ allocation, remaining, waitlisted, connected, seed }: {
  allocation: number; remaining: number; waitlisted: number; connected: boolean; seed: number
}) {
  const tone = remaining === 0 ? 'exhausted' : connected ? 'steady' : 'isolated'
  const spacing = 27
  // Reserve room for a queue, so the island holds still when the first request waits.
  const box = useMemo(() => {
    const land = landCells(seed, allocation)
    const { left, right, top, bottom } = extentOf([land, offshoreCells(seed, land, cellsFor(24, 1), 0)])
    // Include the outer contours, which reach about three cells past the land.
    const pad = 3.1
    const reach = Math.max(left + pad, right + 1)
    return `${-reach * spacing} ${-(top + pad) * spacing} ${2 * reach * spacing} ${(top + bottom + 2 * pad) * spacing}`
  }, [seed, allocation])
  return (
    <svg viewBox={box} className="mx-auto max-h-[24vh] w-full md:max-h-[52vh]" role="img" aria-label={`${plural(remaining, 'right')} left of ${allocation}`}>
      <IslandField seed={seed} spacing={spacing} unit={1} allocation={allocation} confirmed={allocation - remaining} waitlisted={Math.min(waitlisted, 60)} offshoreDirection={0} tone={tone} />
    </svg>
  )
}

export default function TerminalPage() {
  const terminal = useTerminal()
  const [target, setTarget] = useState('')
  const { desk, busy, error, connection } = terminal
  const state = desk?.readiness
  if (terminal.restoring) return <p className="p-6">{error ?? 'Opening terminal records…'}</p>
  if (!desk || !state || state.state === 'UNPROVISIONED') {
    return (
      <PreviewTerminal activation={
        <label className="ml-3 font-semibold text-accent">
          Activate terminal
          <input type="file" accept=".json,application/json" aria-label="Activate terminal" disabled={busy}
            className="ml-2 text-sm text-soft" onChange={async event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) await terminal.activate(await file.text())
            }} />
          {error && <span role="alert" className="text-critical">{error}</span>}
        </label>
      } />
    )
  }
  if (!state.scope || !state.identity || !['READY', 'OFFLINE_READY'].includes(state.state)) {
    return <section className="p-6"><h2 className="text-xl font-semibold">{state.state === 'INVALID_GENERATION' ? 'Generation retired' : 'Recovery required'}</h2>
      <p>Bookings are paused. Keep this profile and contact the operator.</p></section>
  }
  const { inventory, history, estimate, sync } = desk
  const { identity, scope, flight, remainingRights, pendingCount } = state
  const selected = inventory.find(row => row.rightId === target)
  const confirmable = selected ? selected.locallyConfirmable : remainingRights > 0
  const last = history[0]
  const connected = connection === 'CONNECTED'
  const allocation = inventory.filter(row => row.state === 'LOCAL_AVAILABLE' || row.state === 'LOCAL_CONSUMED').length
  const waiting = desk.waiting
  return (
    <div className="flex flex-1 flex-col">
      <p className="border-b border-line bg-surface px-4 py-2.5 text-sm text-soft md:px-6">
        <b className="font-semibold text-ink">Live terminal.</b> {state.shellAvailable ? 'Ready for offline refresh.' : 'Reload online to cache the application shell.'}
        {' '}Generation {scope.allocationGeneration} · {identity.datasetId}
      </p>
      <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)]">
        <section aria-label="Booking desk" className={`flex flex-col gap-5 border-t-2 p-4 md:p-8 ${connected ? 'border-transparent' : 'border-offline'}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">Terminal {identity.terminalId} · {identity.branchId}</h2>
              <p className="mt-2 text-soft">{flight ? `${flight.airline} · ${flight.flightNumber} · ${flight.departure} → ${flight.destination}` : plural(inventory.length, 'place')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-2"><StatusGlyph status={connected ? 'connected' : connection === 'OFFLINE' ? 'isolated' : 'unknown'} />
                {connection === 'OFFLINE' ? 'Island Mode' : connection.replaceAll('_', ' ')}</span>
              <Button disabled={busy} onClick={terminal.retry}>Retry sync</Button>
            </div>
          </div>
          <div className="grid flex-1 content-center items-center gap-6 md:grid-cols-[minmax(0,1.25fr)_minmax(16rem,1fr)]">
            <RightsIsland allocation={allocation} remaining={remainingRights} waitlisted={Math.min(waiting, 60)} connected={connected} seed={0} />
            <div>
              <p className="figure-value text-[clamp(4.5rem,8vw,7.5rem)] tracking-[-0.045em]" data-testid="rights-left">{formatCount(remainingRights)}</p>
              <p className="mt-2 text-lg text-soft">of {plural(allocation, 'right')} left on this terminal</p>
              {flight && <label className="mt-4 block">Seat
                <select className="field" value={target} onChange={event => setTarget(event.target.value)}>
                  <option value="">Choose a seat</option>
                  {inventory.map(row => <option key={row.rightId} value={row.rightId} disabled={row.state === 'BOOKED'}>
                    {row.label} · {row.state === 'BOOKED' ? 'Booked' : row.state === 'LOCAL_CONSUMED' ? 'Used here'
                      : row.locallyConfirmable ? 'Available here' : 'Remote status unknown'}
                  </option>)}
                </select>
              </label>}
              <Button kind="primary" disabled={busy || Boolean(flight && !selected)} className="mt-6 min-h-14! w-full text-lg"
                onClick={() => terminal.book(scope.businessEventId, selected?.rightId)}>
                {confirmable ? 'Confirm booking' : 'Add to waitlist'}
              </Button>
              <p aria-live="polite" className="mt-3 min-h-6">{error ?? (last && (
                last.status === 'rejected' ? `Review required · ${last.rejectionReason}` :
                  `${last.event.outcome === 'confirmed' ? 'Confirmed' : 'Waitlisted'} ${last.resourceLabel ?? ''} · ${last.status === 'pending' ? 'Saved locally' : 'Synced'}`
              ))}</p>
            </div>
          </div>
        </section>
        <section aria-label="Terminal activity" className="flex flex-col gap-6 border-t border-line p-4 md:p-8 lg:border-t-0 lg:border-l">
          <dl className="grid grid-cols-2 gap-6">
            <Figure label="Survival clock" value={estimate?.available ? formatDuration(estimate.minutes) : missing} />
            <Figure label="Waiting to sync" value={formatCount(pendingCount)} tone={pendingCount > 0 ? 'offline' : undefined} />
          </dl>
          <p className="text-sm text-soft">{estimate?.available ? `${estimate.requestsPerMinute.toFixed(2)} requests per minute` : 'Estimate needs three recent requests.'} · {waiting} waitlisted</p>
          {sync?.error && <p role="alert" className="text-critical">Sync needs attention · {sync.error}</p>}
          {sync && <SyncPanel summary={summarizeSync(sync)} />}
          <h2 className="font-semibold">Recent activity</h2>
          <table className="ledger" aria-label="Recent activity">
            <thead><tr><th>Time</th><th>Outcome</th><th>Right</th><th>Sync</th></tr></thead>
            <tbody>{history.map(row => <tr key={row.operationId}>
              <td>{formatClock(new Date(row.recordedAt))}</td><td>{row.event.outcome}</td><td>{row.resourceLabel ?? missing}</td>
              <td>{row.receipt?.status ?? row.status}</td>
            </tr>)}</tbody>
          </table>
        </section>
      </div>
    </div>
  )
}

function PreviewTerminal({ activation }: { activation: React.ReactNode }) {
  const [preview, setPreview] = useState(() => createPreview())
  const now = useNow(preview.entries.length > 0)
  const branch = previewBranches.findIndex(item => item.id === preview.branchId)
  const allocation = assignedRights(preview)
  const remaining = rightsLeft(preview)
  const last = preview.entries[0]
  const clock = survival(preview, Math.max(now, last?.time.getTime() ?? 0))
  const pending = pendingCount(preview)
  const status: BranchStatus = preview.connected ? 'connected' : 'isolated'

  return (
    <div className="flex flex-1 flex-col">
      <p className="border-b border-line bg-surface px-4 py-2.5 text-sm text-soft md:px-6">
        <b className="font-semibold text-ink">Preview terminal.</b> Bookings use the real decision rule but stay in this tab. Nothing is saved or sent.
        {activation}
      </p>
      <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)]">
        <section aria-label="Booking desk" className={`flex flex-col gap-5 border-t-2 p-4 transition-colors md:p-8 ${preview.connected ? 'border-transparent' : 'border-offline'}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <label className="flex items-center gap-3">
                <span className="sr-only">Terminal</span>
                <select className="field w-auto! text-lg font-semibold" value={preview.branchId} onChange={event => setPreview(createPreview(event.target.value))}>
                  {previewBranches.map(({ id, name }) => <option key={id} value={id}>{name} front desk</option>)}
                </select>
              </label>
              <p className="mt-2 text-soft">Sample event, {plural(preview.booking.resource.capacity, 'place')} across all branches</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="flex items-center gap-2 text-lg"><StatusGlyph status={status} />{statusLabels[status]}</span>
              <Button onClick={() => setPreview({ ...preview, connected: !preview.connected })}>
                {preview.connected ? <Unplug aria-hidden="true" /> : <Plug aria-hidden="true" />}
                {preview.connected ? 'Simulate lost connection' : 'Restore connection'}
              </Button>
            </div>
          </div>

          <div className="grid flex-1 content-center items-center gap-6 md:grid-cols-[minmax(0,1.25fr)_minmax(16rem,1fr)]">
            <RightsIsland allocation={allocation} remaining={remaining} waitlisted={preview.entries.length - (allocation - remaining)} connected={preview.connected} seed={branch} />
            <div>
              <p className={`figure-value text-[clamp(4.5rem,8vw,7.5rem)] tracking-[-0.045em] ${remaining === 0 ? 'text-critical' : ''}`} data-testid="rights-left">{formatCount(remaining)}</p>
              <p className="mt-2 text-lg text-soft">of {plural(allocation, 'right')} left on this terminal</p>
              <Button kind="primary" className="mt-6 min-h-14! w-full text-lg" onClick={() => setPreview(book(preview, new Date()))}>
                {remaining > 0 ? 'Confirm booking' : 'Add to waitlist'}
              </Button>
              <p aria-live="polite" className="mt-3 min-h-6">
                {last?.operation.outcome === 'confirmed' && <>Booking confirmed with right <b className="font-mono font-medium">{last.operation.rightId}</b>.</>}
                {last?.operation.outcome === 'waitlisted' && <span className="text-critical">No rights left. Request added to the waitlist.</span>}
              </p>
              <div className="-ml-2.5 flex flex-wrap">
                <Button kind="quiet" onClick={() => setPreview(book(preview, new Date(), 10))}>Simulate 10 requests</Button>
                <Button kind="quiet" disabled={preview.entries.length === 0 && preview.connected} onClick={() => setPreview(createPreview(preview.branchId))}>Reset preview</Button>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Terminal activity" className="flex flex-col gap-6 border-t border-line p-4 md:p-8 lg:border-t-0 lg:border-l">
          <dl className="grid grid-cols-2 gap-6">
            <Figure
              label="Survival clock"
              value={clock?.available ? formatDuration(clock.minutes) : missing}
              tone={clock?.available && clock.minutes < 5 ? 'critical' : undefined}
            />
            <Figure label="Waiting to sync" value={formatCount(pending)} tone={pending > 0 ? 'offline' : undefined} />
          </dl>
          <p className="-mt-3 text-sm text-soft">
            {remaining === 0 ? 'Every right on this terminal is used.'
              : clock?.available ? `Time until rights run out at ${clock.requestsPerMinute.toFixed(1)} requests per minute.`
                : 'The clock starts after 3 requests and 10 seconds.'}
            {pending > 0 && ' This preview never sends them.'}
          </p>
          <div className="min-h-0 border-t border-line pt-4">
            <h2 className="font-semibold">Recent activity</h2>
            {preview.entries.length === 0 ? <p className="mt-2 text-soft">Confirmed and waitlisted requests appear here.</p> : (
              <table className="ledger mt-1" aria-label="Recent activity">
                <thead><tr><th scope="col">Time</th><th scope="col" className="text-left!">Outcome</th><th scope="col">Right</th><th scope="col">Sync</th></tr></thead>
                <tbody>
                  {preview.entries.slice(0, 10).map(({ operation, time, offline }) => (
                    <tr key={operation.eventId}>
                      <td>{formatClock(time)}</td>
                      <td className={`text-left! ${operation.outcome === 'waitlisted' ? 'text-critical' : ''}`}>{operation.outcome === 'confirmed' ? 'Confirmed' : 'Waitlisted'}</td>
                      <td className="font-mono text-sm">{operation.rightId ?? missing}</td>
                      <td className={offline ? 'text-offline' : 'text-soft'}>{offline ? 'Pending' : 'Preview'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {preview.entries.length > 10 && <p className="mt-2 text-sm text-soft">Showing the latest 10 of {formatCount(preview.entries.length)}.</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
