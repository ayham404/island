import { useMemo, useState } from 'react'
import { Segments } from '../../components/ui/Segments'
import { formatCount } from '../../utils/format'
import type { PlanResult, SimulationEvent } from '../../simulation'
import type { Playback } from '../playback/controller'
import { usePlaybackValue } from '../playback/hooks'

const bookingEvents = new Set<SimulationEvent['type']>(['BOOKING_REQUESTED', 'BOOKING_CONFIRMED', 'BOOKING_WAITLISTED'])
const visibleRows = 40

function describe(event: SimulationEvent, names: ReadonlyMap<string, string>): string {
  const name = 'branchId' in event ? names.get(event.branchId) ?? event.branchId : ''
  switch (event.type) {
    case 'SIMULATION_STARTED': return `Simulation started with ${formatCount(event.capacity)} rights`
    case 'OUTAGE_STARTED': return 'Connection to the central server lost'
    case 'OUTAGE_ENDED': return 'Connection restored'
    case 'BRANCH_ISOLATED': return `${name} isolated`
    case 'ISLAND_MODE_ACTIVATED': return `${name} entered Island Mode with ${formatCount(event.remaining)} rights`
    case 'BOOKING_REQUESTED': return `${name} received ${event.requestId.replace('-', ' ')}`
    case 'BOOKING_CONFIRMED': return `${name} confirmed ${event.requestId.replace('-', ' ')}, ${formatCount(event.remaining)} left`
    case 'BOOKING_WAITLISTED': return `${name} waitlisted ${event.requestId.replace('-', ' ')}`
    case 'RESOURCE_WARNING': return `${name} running low, ${formatCount(event.remaining)} left`
    case 'ALLOCATION_EXHAUSTED': return `${name} has no rights left`
    case 'SIMULATION_COMPLETED': return `Simulation completed, ${formatCount(event.metrics.completed)} confirmed`
  }
}

const tones: Partial<Record<SimulationEvent['type'], string>> = {
  RESOURCE_WARNING: 'text-offline', ALLOCATION_EXHAUSTED: 'text-critical', BOOKING_WAITLISTED: 'text-critical',
}

interface EventLogProps {
  readonly plan: PlanResult
  readonly playback: Playback
  readonly names: ReadonlyMap<string, string>
}

/** Engine events up to the playhead, newest first. Only the latest rows are in the document. */
export function EventLog({ plan, playback, names }: EventLogProps) {
  const [filter, setFilter] = useState<'key' | 'all'>('key')
  const events = useMemo(
    () => filter === 'all' ? plan.timeline : plan.timeline.filter(event => !bookingEvents.has(event.type)),
    [plan, filter],
  )
  const shown = usePlaybackValue(playback, source => {
    const { cursor } = source.getFrame()
    let low = 0
    let high = events.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (events[middle]!.sequence <= cursor) low = middle + 1
      else high = middle
    }
    return low
  }, 0)
  const rows = events.slice(Math.max(0, shown - visibleRows), shown).reverse()

  return (
    <section aria-label="Event log" className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Events</h3>
        <Segments label="Event filter" value={filter} onChange={setFilter} options={[{ value: 'key', label: 'Key events' }, { value: 'all', label: 'All' }]} />
      </div>
      <ol className="mt-2 max-h-80 overflow-y-auto border-t border-line" tabIndex={0} aria-label="Events, newest first">
        {rows.map(event => (
          <li key={event.eventId} className="grid grid-cols-[4.5rem_1fr] border-b border-line/60 py-1.5 text-sm">
            <span className="text-soft tabular-nums">min {event.minute}</span>
            <span className={tones[event.type]}>{describe(event, names)}</span>
          </li>
        ))}
      </ol>
      {shown > visibleRows && <p className="mt-2 text-sm text-soft">Latest {visibleRows} of {formatCount(shown)} events.</p>}
    </section>
  )
}
