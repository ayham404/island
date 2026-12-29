import { Handle, Position, type NodeProps } from '@xyflow/react'
import { useMemo } from 'react'
import { useBranchFrame } from '../../features/playback/hooks'
import { serverFrame, type BranchFrame } from '../../features/playback/track'
import { formatChange, formatCount, formatPercent, missing } from '../../utils/format'
import { IslandField, type IslandFieldProps } from './IslandField'
import { cableTo } from './layout'
import { RequestTape } from './RequestTape'
import { useStage } from './stage-context'
import { StatusGlyph, statusLabels } from './StatusGlyph'

function toneFor(frame: BranchFrame, stale: boolean, unregistered: boolean): IslandFieldProps['tone'] {
  if (unregistered) return 'empty'
  if (stale) return 'stale'
  if (frame.status === 'exhausted') return 'exhausted'
  if (frame.status === 'warning') return 'warning'
  return frame.link === 'isolated' ? 'isolated' : 'steady'
}

export function BranchNode({ id }: NodeProps) {
  const stage = useStage()
  const { layout, playback, mode, change, unregistered } = stage
  const { seed, x, cx, cy, width } = layout.branches[id]!
  const live = useBranchFrame(playback, id, stage.frames[id]!)
  const stale = stage.centralView && live.link === 'isolated'
  // Local bookings stay invisible to the server until they are delivered.
  const frame = stale ? serverFrame(live) : live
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
            offshoreDirection={layout.offshoreDirection} tone={toneFor(frame, stale, unregistered)}
            markIdle={idle} arrivals={arrivals}
          >
            <g className="cable" data-link={unregistered ? 'unknown' : live.link} transform={`translate(${-cx} ${-cy})`}>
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
        {unregistered ? (
          <p className="branch-count"><span>Waiting for a terminal</span></p>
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
        ) : !unregistered && (
          <>
            <RequestTape track={stale ? null : stage.track} branchId={id} playback={playback} ghostDemand={stage.ghostDemand} />
            <dl className="branch-tally">
              <div><dt>Confirmed</dt><dd>{stale ? missing : formatCount(frame.confirmed)}</dd></div>
              <div data-alert={frame.waitlisted > 0 || undefined}><dt>Waitlisted</dt><dd>{stale ? missing : formatCount(frame.waitlisted)}</dd></div>
            </dl>
          </>
        )}
      </div>
    </div>
  )
}
