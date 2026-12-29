import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Figure } from '../../components/ui/Figure'
import { enrollmentMarker } from '../../offline/database'
import { blackBoxService } from '../../services/blackBox'
import { syncService } from '../../services/terminal'
import type { BlackBox } from '../../types/experience'
import { formatCount, formatJod } from '../../utils/format'

export function BlackBoxPanel({ showSimulation }: { showSimulation: () => void }) {
  const [box, setBox] = useState<BlackBox | null>(null)
  const [incident, setIncident] = useState('')
  const [incidents, setIncidents] = useState<readonly string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    if (!localStorage.getItem(enrollmentMarker)) return
    let revision = 0
    const update = async () => {
      const token = ++revision
      try {
        const [next, history] = await Promise.all([blackBoxService.load(incident || undefined), blackBoxService.incidents()])
        if (token !== revision) return
        setIncidents(history.map(row => row.incidentId))
        setBox(old => old && old.cursor < old.events.length ? next.replay().step(old.cursor) : next)
        setError('')
      } catch {
        if (token === revision) setError('Local records require review.')
      }
    }
    void update()
    const unsubscribe = syncService.subscribe(update)
    return () => { revision++; unsubscribe() }
  }, [incident])
  return (
    <section className="flex flex-col gap-5 p-6" aria-label="Black Box">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-xl font-semibold">Black Box · Local terminal history</h2>
        <Button onClick={showSimulation}>Simulation replay</Button>
        {incidents.length > 0 && <label>Incident <select className="field w-auto!" value={incident} onChange={event => {
          setBox(null)
          setIncident(event.target.value)
        }}>
          <option value="">All records</option>
          {incidents.map((id, index) => <option key={id} value={id}>Outage {index + 1}</option>)}
        </select></label>}
      </div>
      {error ? <p role="alert">{error}</p> : !box ? <p>Activate a terminal to record local history.</p> : <>
        <p className="text-soft">Terminal {box.events[0]?.terminalId} · Device sequence. Server receipt times appear when available.</p>
        <dl className="flex flex-wrap gap-6">
          <Figure label="Confirmed locally" value={formatCount(box.current.confirmed)} />
          <Figure label="Waitlisted" value={formatCount(box.current.waitlisted)} />
          <Figure label="Unused" value={formatCount(box.current.unused)} />
          <Figure label="Stranded" value={formatCount(box.current.stranded)} />
          <Figure label="Duplicates reconciled" value={formatCount(box.current.duplicatesPrevented)} />
          {box.current.estimatedValueMinor !== null && <Figure label="Estimated value" value={formatJod(box.current.estimatedValueMinor)} />}
        </dl>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setBox(box.replay())}>Replay from start</Button>
          <Button disabled={!box.cursor} onClick={() => setBox(box.step(-1))}>Back</Button>
          <Button disabled={box.cursor === box.events.length} onClick={() => setBox(box.step(1))}>Next</Button>
          <Button onClick={() => setBox(box.step(box.events.length))}>End</Button>
          <span>{box.cursor} / {box.events.length}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="ledger" aria-label="Terminal timeline">
            <thead><tr><th>Sequence</th><th>Event</th><th>Device time</th><th>Rights</th><th>Server receipt</th></tr></thead>
            <tbody>{box.visible.slice(-50).reverse().map(row => <tr key={row.id}>
              <td>{row.sequence}</td><td>{row.event.type.replaceAll('_', ' ')}</td>
              <td>{row.at}</td><td>{row.change || '—'}</td><td>{row.receivedAt ?? '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </section>
  )
}
