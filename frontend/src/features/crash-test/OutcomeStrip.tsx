import { useMemo } from 'react'
import type { Track } from '../playback/track'
import { stripHeight, stripPaths } from './outcomes'

interface OutcomeStripProps {
  readonly track: Track
  readonly delayMs: number
  /** Request under the pointer, shared by both plans. */
  readonly focus: number | null
  readonly onFocus: (request: number | null) => void
}

/** Every request in arrival order for one plan. Dense streams are counted into bins. */
export function OutcomeStrip({ track, delayMs, focus, onFocus }: OutcomeStripProps) {
  const { confirmed, waitlisted } = useMemo(() => stripPaths(track), [track])
  return (
    <div
      className="relative h-full w-full"
      onPointerMove={event => {
        const box = event.currentTarget.getBoundingClientRect()
        const share = (event.clientX - box.left) / box.width
        onFocus(Math.min(track.requestCount - 1, Math.max(0, Math.floor(share * track.requestCount))))
      }}
      onPointerLeave={() => onFocus(null)}
    >
      <svg viewBox={`0 0 1000 ${stripHeight}`} preserveAspectRatio="none" className="outcome-strip h-full w-full" style={{ animationDelay: `${delayMs}ms` }} aria-hidden="true">
        <path d={confirmed} className="fill-accent" />
        <path d={waitlisted} className="fill-critical" />
      </svg>
      {focus !== null && (
        <span className="pointer-events-none absolute -inset-y-1.5 border-x border-ink" style={{ left: `${focus / track.requestCount * 100}%`, width: `max(3px, ${100 / track.requestCount}%)` }} />
      )}
    </div>
  )
}
