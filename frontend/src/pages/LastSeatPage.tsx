import { ArrowRight, Plug, RotateCcw, Unplug } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '../components/ui/Button'
import { Segments } from '../components/ui/Segments'
import { createLastSeatDriver } from '../features/last-seat/driver'
import { LastSeatStage } from '../features/last-seat/LastSeatStage'
import { describeRun } from '../features/last-seat/story'
import { desks, type Desk, type LastSeatView } from '../features/last-seat/types'

function headline({ link, requests, report, lastSeat }: LastSeatView): string {
  if (report) return report.doubleBookings === 0 ? 'One seat. One booking. No conflict.' : 'The seat was sold twice.'
  if (link === 'synchronizing') return 'The connection is back.'
  if (requests.length > 0) return `Who gets seat ${lastSeat}?`
  return link === 'offline' ? 'Connection lost.' : 'One seat remains.'
}

export default function LastSeatPage() {
  const [driver] = useState(createLastSeatDriver)
  const view = useSyncExternalStore(driver.subscribe, driver.getView)
  // A reset cancels anything still running, and the driver stays usable after a remount.
  useEffect(() => () => { void driver.reset('A') }, [driver])

  const { link, requests, owner } = view
  const deciding = requests.some(request => request.outcome === null)
  const asked = (desk: Desk) => requests.some(request => request.desk === desk)
  return (
    <div className="flex flex-1 flex-col px-4 py-5 md:min-h-0 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div className="max-w-3xl min-w-0 flex-1 basis-80" aria-live="polite">
          <h2 className="display text-4xl 2xl:text-5xl">{headline(view)}</h2>
          <p className="mt-2 text-lg text-soft">{describeRun(view)}</p>
        </div>
        <div className="grid justify-items-start gap-2 sm:justify-items-end">
          {driver.source === 'preview' && <p className="provenance text-sm">Preview, not a live terminal</p>}
          <Segments
            label="Desk that holds the last seat" value={owner} onChange={next => { void driver.reset(next) }}
            options={desks.map(desk => ({ value: desk, label: `Desk ${desk} holds ${view.lastSeat}` }))}
          />
        </div>
      </div>
      <div className="fit py-4 md:min-h-96"><LastSeatStage view={view} /></div>
      <div className="grid grid-cols-2 gap-3 border-t border-line pt-4 max-sm:[&_button]:px-2! max-sm:[&_button]:text-sm! sm:flex sm:flex-wrap sm:items-center sm:justify-center">
        {link === 'connected' && <Button kind="primary" onClick={() => { void driver.disconnect() }}><Unplug aria-hidden="true" />Cut the connection</Button>}
        {link === 'offline' && (
          <>
            {(['B', 'A'] as const).map(desk => (
              <Button key={desk} disabled={asked(desk) || deciding} onClick={() => { void driver.request(desk) }}>Desk {desk} asks for {view.lastSeat}<ArrowRight aria-hidden="true" className="max-sm:hidden" /></Button>
            ))}
            <Button kind="primary" disabled={deciding || requests.length === 0} onClick={() => { void driver.reconnect() }}><Plug aria-hidden="true" />Reconnect</Button>
          </>
        )}
        <Button kind="quiet" disabled={link === 'connected'} onClick={() => { void driver.reset(owner) }}><RotateCcw aria-hidden="true" />Start again</Button>
      </div>
    </div>
  )
}
