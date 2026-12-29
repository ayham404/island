import { useEffect, useRef } from 'react'
import { RequestTape } from '../../components/network/RequestTape'
import { StatusGlyph, statusLabels } from '../../components/network/StatusGlyph'
import { formatCount } from '../../utils/format'
import type { Playback } from '../playback/controller'
import { useBranchFrame } from '../playback/hooks'
import { restingFrame } from '../playback/track'

function Lane({ playback, id, name }: { playback: Playback; id: string; name: string }) {
  const { track } = playback
  const frame = useBranchFrame(playback, id, restingFrame(track.allocation[id]!))
  const marks = track.milestones.filter(({ branchId, type }) => branchId === id && (type === 'RESOURCE_WARNING' || type === 'ALLOCATION_EXHAUSTED'))
  return (
    <div className="grid gap-x-6 gap-y-2 border-t border-line py-4 md:grid-cols-[11rem_1fr]">
      <div className="flex items-start justify-between gap-4 md:block">
        <p className="text-lg font-semibold">{name}</p>
        <p className="mt-0.5 flex items-center gap-2 text-sm text-soft"><StatusGlyph status={frame.status} />{statusLabels[frame.status]}</p>
        <p className="mt-1 text-sm text-soft tabular-nums"><b className="font-semibold text-ink">{formatCount(frame.confirmed)}</b> confirmed, <b className={`font-semibold ${frame.waitlisted > 0 ? 'text-critical' : 'text-ink'}`}>{formatCount(frame.waitlisted)}</b> waitlisted</p>
      </div>
      <div className="relative min-w-0 pt-5">
        {marks.map(({ sequence, minute, type, position }) => (
          <span key={sequence} className={`absolute top-0 bottom-0 border-l pl-1.5 text-xs leading-4 whitespace-nowrap ${type === 'ALLOCATION_EXHAUSTED' ? 'border-critical text-critical' : 'border-offline text-offline max-md:text-transparent'}`} style={position > 0.8 ? { right: `${(1 - position) * 100}%`, borderLeft: 0, borderRight: '1px solid', paddingRight: 6 } : { left: `${position * 100}%` }}>
            {type === 'ALLOCATION_EXHAUSTED' ? `Out at min ${minute}` : 'Low'}
          </span>
        ))}
        <RequestTape track={track} branchId={id} playback={playback} ghostDemand className="h-12!" />
      </div>
    </div>
  )
}

/** One lane per branch on a shared time axis, with a single playhead across all of them. */
export function IncidentLanes({ playback, names }: { playback: Playback; names: ReadonlyMap<string, string> }) {
  const head = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const update = () => { if (head.current) head.current.style.left = `${playback.getFrame().progress * 100}%` }
    update()
    return playback.subscribe(update)
  }, [playback])
  return (
    <section aria-label="Incident timeline" className="relative">
      {[...names].map(([id, name]) => <Lane key={id} playback={playback} id={id} name={name} />)}
      <div className="pointer-events-none absolute inset-y-0 right-0 left-0 md:left-50" aria-hidden="true">
        <span ref={head} className="absolute inset-y-0 w-px bg-ink/70" />
      </div>
    </section>
  )
}
