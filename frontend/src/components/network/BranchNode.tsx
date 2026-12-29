import { Handle, Position, type NodeProps } from '@xyflow/react'
import { useMemo } from 'react'
import { estimateSurvival } from '../../domain'
import { useBranchFrame, usePlaybackValue } from '../../features/playback/hooks'
import { serverFrame, type BranchFrame } from '../../features/playback/track'
import { formatChange, formatCount, formatPercent, missing } from '../../utils/format'
import { IslandField, type IslandFieldProps } from './IslandField'
import { cableTo } from './layout'
import { RequestTape } from './RequestTape'
import { useStage } from './stage-context'
import { StatusGlyph, statusLabels } from './StatusGlyph'

function toneFor(frame: BranchFrame, stale: boolean, withoutData: boolean): IslandFieldProps['tone'] {
  if (withoutData) return 'empty'
  if (stale) return 'stale'
  if (frame.status === 'exhausted') return 'exhausted'
  if (frame.status === 'warning') return 'warning'
  return frame.link === 'isolated' ? 'isolated' : 'steady'
}

/** Minutes the remaining rights would last at the pace seen so far, or null without enough requests. */
function minutesLeft({ remaining, confirmed, waitlisted }: BranchFrame, minute: number): number | null {
  if (minute < 5 || remaining === 0) return null
  const { minutes } = estimateSurvival({
    remainingRights: remaining, observedRequests: confirmed + waitlisted, observationMinutes: minute, minimumSamples: 3,
  })
  return minutes === null ? null : Math.round(minutes)
}

export function BranchNode({ id }: NodeProps) {
  const stage = useStage()
  const { layout, playback, mode, change, withoutData } = stage
  const { seed, x, cx, cy, width } = layout.branches[id]!
  const live = useBranchFrame(playback, id, stage.frames[id]!)
  const stale = stage.centralView && live.link === 'isolated'
  // Local bookings stay invisible to the server until they are delivered.
  const frame = stale ? serverFrame(live) : live
  const minute = usePlaybackValue(playback, source => source.getFrame().minute, 0)
  const lasting = mode === 'running' && live.link === 'isolated' && !stale && !layout.compact ? minutesLeft(frame, minute) : null
  const name = stage.branches.find(branch => branch.id === id)!.name
  const moved = mode === 'proposal' ? change?.[id] : undefined
  const idle = stage.markIdle && frame.remaining > 0
  const cable = cableTo(layout, layout.branches[id]!)
  const cap = layout.compact ? 5 : 8
  const arrivals = useMemo(() => {
    const landing = stage.flights.filter(flight => flight.toBranch === id)
    return landing.length > 0 ? new Map(landing.map(flight => [flight.toCell, flight.delayMs])) : null
  }, [stage.flights, id])

  return (
    <div className="branch" data-selected={stage.selected === id || undefined} data-dimmed={(stage.selected !== null && stage.selected !== id) || undefined}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <svg className="branch-field" width={width} height={layout.labelTop - layout.server.y} aria-hidden="true">
        <g transform={`translate(${cx - x} ${cy - layout.server.y})`}>
          <IslandField
            seed={seed} spacing={layout.spacing} unit={layout.unit}
            allocation={frame.allocation} confirmed={frame.confirmed} waitlisted={frame.waitlisted}
            offshoreDirection={layout.offshoreDirection} tone={toneFor(frame, stale, withoutData)}
            markIdle={idle} arrivals={arrivals}
          >
            <g className="cable" data-link={withoutData ? 'unknown' : live.link} transform={`translate(${-cx} ${-cy})`}>
              <path d={cable.stub} className="cable-line" data-part="stub" />
              <path d={cable.full} className="cable-flow" />
              <path d={`M${cable.breakBottom.x - cap} ${cable.breakBottom.y}h${cap * 2}`} className="cable-cap" data-part="stub" />
            </g>
          </IslandField>
        </g>
      </svg>
      <div className="branch-label" style={{ top: layout.labelTop - layout.server.y }}>
        <div className="branch-heading">
          <span className="branch-name">{name}</span>
          <span className="branch-status" data-status={frame.status}>
            <StatusGlyph status={frame.status} />{statusLabels[frame.status]}
          </span>
        </div>
        {withoutData ? (
          <p className="branch-count"><span>Live counts not connected</span></p>
        ) : moved ? (
          <p className="branch-count" data-emphasis={moved.to > moved.from ? 'gain' : undefined}>
            <s>{formatCount(moved.from)}</s><b>{formatCount(moved.to)}</b>
            <span>rights{moved.to !== moved.from && ` (${formatChange(moved.to - moved.from)})`}</span>
          </p>
        ) : (
          <p className="branch-count" data-emphasis={idle ? 'idle' : frame.status === 'exhausted' ? 'exhausted' : undefined}>
            <b>{formatCount(frame.remaining)}</b>
            <span>{stale ? 'last known rights' : idle ? 'rights sitting idle' : `of ${formatCount(frame.allocation)} rights left`}</span>
          </p>
        )}
        {moved ? (
          <p className="branch-share">
            <span className="branch-share-bar"><i style={{ width: `${moved.share * 100}%` }} /></span>
            <span><b>{formatPercent(Math.round(moved.share * 100))}</b> of forecast demand</span>
          </p>
        ) : !withoutData && (
          <>
            <RequestTape track={stale ? null : stage.track} branchId={id} playback={playback} ghostDemand={stage.ghostDemand} />
            <dl className="branch-tally">
              <div><dt>Confirmed</dt><dd>{stale ? missing : formatCount(frame.confirmed)}</dd></div>
              <div data-alert={frame.waitlisted > 0 || undefined}><dt>Waitlisted</dt><dd>{stale ? missing : formatCount(frame.waitlisted)}</dd></div>
              {lasting !== null && <div><dt>Lasts</dt><dd>{lasting} min</dd></div>}
            </dl>
          </>
        )}
      </div>
    </div>
  )
}
