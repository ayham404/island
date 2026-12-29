import { ReactFlow, type Edge, type EdgeTypes, type Node, type NodeTypes } from '@xyflow/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from '../../utils/motion'
import { BranchNode } from './BranchNode'
import { CableEdge } from './CableEdge'
import { FlightLayer } from './FlightLayer'
import { flightMs, layoutStage, planFlights, type BranchBounds, type StageMetrics } from './layout'
import { ServerNode } from './ServerNode'
import { StageContext, type StageView } from './stage-context'

const nodeTypes: NodeTypes = { branch: BranchNode, server: ServerNode }
const edgeTypes: EdgeTypes = { cable: CableEdge }
const fixedViewport = { x: 0, y: 0, zoom: 1 }

export interface NetworkStageProps extends Pick<StageView, 'branches' | 'mode' | 'playback' | 'frames' | 'server' | 'track'> {
  readonly bounds: readonly BranchBounds[]
  readonly readServer?: StageView['readServer']
  readonly ghostDemand?: boolean
  readonly markIdle?: boolean
  readonly change?: StageView['change']
  readonly centralView?: boolean
  readonly withoutData?: boolean
  readonly dimmed?: boolean
  readonly selected?: string | null
  readonly onSelect?: (id: string | null) => void
  readonly label: string
}

/** Size of the stage and of the label block, both of which respond to the viewport. */
function useStageMetrics() {
  const root = useRef<HTMLDivElement>(null)
  const [metrics, setMetrics] = useState<StageMetrics | null>(null)
  useEffect(() => {
    const element = root.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      const labelHeight = Number.parseFloat(getComputedStyle(element).getPropertyValue('--label-height')) || 150
      const { clientWidth: width, clientHeight: height } = element
      if (width > 0 && height > 0) setMetrics({ width, height, labelHeight })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { root, metrics }
}

export function NetworkStage({
  bounds, branches, mode, playback, frames, server, track, label,
  ghostDemand = false, markIdle = false, change = null, centralView = false, withoutData = false, dimmed = false,
  selected = null, onSelect, readServer = null,
}: NetworkStageProps) {
  const { root, metrics } = useStageMetrics()
  const reducedMotion = useReducedMotion()
  const layout = useMemo(() => metrics && layoutStage(metrics, bounds), [metrics, bounds])

  const flights = useMemo(() => {
    if (!layout || !change || mode !== 'proposal' || reducedMotion) return []
    const ids = Object.keys(change)
    return planFlights(
      layout,
      Object.fromEntries(ids.map(id => [id, change[id]!.from])),
      Object.fromEntries(ids.map(id => [id, change[id]!.to])),
    ).map(flight => ({ ...flight, landsAt: flight.delayMs + flightMs }))
  }, [layout, change, mode, reducedMotion])

  const view = useMemo<StageView | null>(() => layout && {
    layout, branches, mode, playback, frames, server, track,
    ghostDemand, markIdle, change, centralView, selected, withoutData, readServer,
    // Cells appear when their flight lands.
    flights: flights.map(flight => ({ ...flight, delayMs: flight.landsAt })),
  }, [layout, branches, mode, playback, frames, server, track, ghostDemand, markIdle, change, centralView, selected, withoutData, readServer, flights])

  const nodes = useMemo<Node[]>(() => layout ? [
    {
      id: 'central-server', type: 'server', data: {}, selectable: false, focusable: false,
      position: { x: layout.server.x, y: layout.server.y }, width: layout.server.width, height: layout.server.height,
    },
    ...branches.map(({ id, name }): Node => ({
      id, type: 'branch', data: {}, selected: selected === id, ariaLabel: `${name} branch`,
      position: { x: layout.branches[id]!.x, y: layout.server.y },
      width: layout.branches[id]!.width, height: layout.height - layout.server.y,
    })),
  ] : [], [layout, branches, selected])

  const edges = useMemo<Edge[]>(() => branches.map(({ id }) => ({
    id: `cable-${id}`, type: 'cable', source: 'central-server', target: id, focusable: false, selectable: false,
  })), [branches])

  const interactive = onSelect !== undefined
  return (
    <div ref={root} className="stage" data-mode={mode} data-interactive={interactive || undefined} data-inactive={dimmed || undefined} role="group" aria-label={label}>
      {view && layout && (
        <StageContext value={view}>
          {/* A different set of branches is a different network. Never mix old nodes with new frames. */}
          <ReactFlow
            key={branches.map(branch => branch.id).join()}
            nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
            defaultViewport={fixedViewport} minZoom={1} maxZoom={1}
            panOnDrag={false} panOnScroll={false} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false}
            preventScrolling={false} autoPanOnNodeFocus={false}
            nodesDraggable={false} nodesConnectable={false} elementsSelectable={interactive} nodesFocusable={interactive}
            attributionPosition="top-right" deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null}
            {...(onSelect && {
              onNodesChange: changes => {
                const chosen = changes.getByType('select').find(change => change.selected)
                if (chosen) onSelect(chosen.id)
              },
              onPaneClick: () => onSelect(null),
            })}
          />
          <FlightLayer flights={flights} layout={layout} />
          {!layout.compact && !withoutData && (
            <ul className="stage-key" aria-label="Key">
              <li><i data-state="free" />{layout.unit === 1 ? 'Booking right' : `${layout.unit.toLocaleString('en')} booking rights`}</li>
              <li><i data-state="used" />Confirmed</li>
              <li><i data-state="waiting" />Waitlisted</li>
            </ul>
          )}
          {layout.compact && layout.unit > 1 && <p className="stage-scale">1 cell = {layout.unit.toLocaleString('en')} rights</p>}
        </StageContext>
      )}
    </div>
  )
}
