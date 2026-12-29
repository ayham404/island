import type { EdgeProps } from '@xyflow/react'
import { usePlaybackValue } from '../../features/playback/hooks'
import type { LinkState } from '../../features/playback/track'
import { cableTo } from './layout'
import { useStage } from './stage-context'

/** The server's half of the link. BranchNode draws the other half so it meets the shoreline. */
export function CableEdge({ target }: EdgeProps) {
  const { layout, playback, frames, unregistered } = useStage()
  const link: LinkState = usePlaybackValue(playback, source => source.branch(target).link, frames[target]!.link)
  const cable = cableTo(layout, layout.branches[target]!)
  const cap = layout.compact ? 5 : 8
  return (
    <g className="cable" data-link={unregistered ? 'unknown' : link}>
      <path d={cable.trunk} className="cable-line" data-part="trunk" />
      <path d={cable.bridge} className="cable-line" data-part="bridge" />
      <path className="cable-cap" data-part="trunk" d={`M${cable.breakTop.x - cap} ${cable.breakTop.y}h${cap * 2}`} />
    </g>
  )
}
