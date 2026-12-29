import { Handle, Position } from '@xyflow/react'
import { usePlaybackValue } from '../../features/playback/hooks'
import type { Playback } from '../../features/playback/controller'
import { useStage } from './stage-context'

const outage = (playback: Playback) => {
  const { cursor } = playback.getFrame()
  return cursor >= playback.track.outageStart && cursor < playback.track.outageEnd
}

/** The mainland. A long hexagon whose side vertices are the cable ports. */
export function ServerNode() {
  const { layout, playback, server, centralView, readServer } = useStage()
  const down = usePlaybackValue(playback, outage, false)
  const live = usePlaybackValue(playback, source => readServer?.(source) ?? null, null)
  const { width, height } = layout.server
  const inset = height / 2 / Math.sqrt(3)
  const link = down ? 'isolated' : server.link
  return (
    <div className="server" data-link={link}>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
      <svg width={width} height={height} aria-hidden="true">
        <path d={`M${inset} 1H${width - inset}L${width - 1} ${height / 2}L${width - inset} ${height - 1}H${inset}L1 ${height / 2}Z`} />
      </svg>
      <p><b>{server.title}</b><span>{!down ? live ?? server.status : centralView ? 'No branch in contact' : 'Unreachable from branches'}</span></p>
    </div>
  )
}
