import { useEffect, useMemo, useRef } from 'react'
import type { Playback } from '../../features/playback/controller'
import type { Track } from '../../features/playback/track'
import { tapePaths } from './tape'

interface RequestTapeProps {
  readonly track: Track | null
  readonly branchId: string
  readonly playback: Playback | null
  readonly ghostDemand?: boolean
  readonly className?: string
}

/** Each request as a mark on the outage timeline. Revealed without rendering React. */
export function RequestTape({ track, branchId, playback, ghostDemand = false, className = '' }: RequestTapeProps) {
  const root = useRef<SVGSVGElement>(null)
  const paths = useMemo(() => track && tapePaths(track, branchId), [track, branchId])

  useEffect(() => {
    const element = root.current
    if (!element) return
    const update = () => {
      const progress = playback ? playback.getFrame().progress : 1
      element.style.setProperty('--shown', String(progress))
    }
    update()
    return playback?.subscribe(update)
  }, [playback, paths])

  return (
    <svg ref={root} viewBox="0 0 1000 100" preserveAspectRatio="none" className={`tape ${className}`} aria-hidden="true">
      <line x1="0" x2="1000" y1="100" y2="100" className="tape-base" />
      {paths && ghostDemand && <path d={paths.demand} className="tape-mark" data-kind="demand" />}
      {paths && (
        <g className="tape-shown">
          <path d={paths.confirmed} className="tape-mark" data-kind="confirmed" />
          <path d={paths.waitlisted} className="tape-mark" data-kind="waitlisted" />
        </g>
      )}
    </svg>
  )
}
