import { useMemo, type CSSProperties } from 'react'
import { extentOf, hexPath, landCells, massPath, offshoreCells, type Cell } from '../../components/network/lattice'
import { useNarrow } from '../../utils/media'
import { crossing } from './story'
import type { RescueView } from './types'

const wide = {
  viewBox: '0 0 940 330', spacing: 25, server: { x: 470, y: 26 },
  a: { x: 222, y: 196 }, b: { x: 746, y: 196 }, queue: Math.PI,
}
const narrow = {
  viewBox: '0 0 400 640', spacing: 23, server: { x: 200, y: 24 },
  a: { x: 250, y: 200 }, b: { x: 200, y: 510 }, queue: Math.PI,
}

const place = (cell: Cell, center: { x: number; y: number }, spacing: number) =>
  ({ x: center.x + cell.x * spacing, y: center.y + cell.y * spacing })

export function RescueStage({ view, guided = false }: { view: RescueView; guided?: boolean }) {
  const stacked = useNarrow()
  const layout = stacked ? narrow : wide
  const { spacing, a, b, server, queue } = layout
  const { step, receiver, giver, cells, localLink } = view
  const queued = receiver.waiting + receiver.served

  const geometry = useMemo(() => {
    // Reserve the shoreline Desk A will need, so its queue never has to move.
    const landA = landCells(0, receiver.soldBefore + queued)
    const landB = landCells(1, cells.length)
    const waiting = offshoreCells(0, landA, queued, queue)
    const [extentA, extentB] = [extentOf([landA]), extentOf([landB])]
    const from = stacked ? { x: b.x, y: b.y - (extentB.top + 1) * spacing } : { x: b.x - (extentB.left + 1) * spacing, y: b.y }
    const to = stacked ? { x: b.x, y: a.y + (extentA.bottom + 1) * spacing } : { x: a.x + (extentA.right + 1) * spacing, y: a.y }
    return { landA, landB, waiting, from, to }
  }, [receiver.soldBefore, queued, cells.length, queue, stacked, a, b, spacing])
  const { landA, landB, waiting, from, to } = geometry

  const hex = hexPath(spacing, 0.9)
  const movers = cells.filter(cell => cell.phase !== 'free')
  const arrived = step === 'received' || step === 'served'
  const shoreA = massPath(landA.slice(0, receiver.soldBefore + (arrived ? movers.length : 0)), spacing)
  const shoreB = massPath(landB.slice(0, arrived ? cells.length - movers.length : cells.length), spacing)
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  const gap = stacked ? { x: 0, y: 22 } : { x: 26, y: 0 }
  const active = step === 'reserved' || step === 'sending' || step === 'received'

  return (
    <div className="rescue" data-step={step} role="group" aria-label="Smart Rescue, experimental simulation">
      <svg viewBox={layout.viewBox} className="rescue-scene" aria-hidden="true">
        <g className="central" data-down="">
          <path d={`M${server.x - 96} ${server.y}L${server.x - 84} ${server.y - 20}H${server.x + 84}L${server.x + 96} ${server.y}L${server.x + 84} ${server.y + 20}H${server.x - 84}Z`} />
          <text x={server.x} y={server.y} dy="0.35em">{guided ? 'Internet disconnected' : 'Internet unavailable'}</text>
        </g>
        {[a, b].map(({ x }, i) => (
          <path key={i} className="rescue-cut" d={stacked ? `M${server.x + (i ? 40 : -40)} ${server.y + 20}v16` : `M${server.x + (i ? 96 : -96)} ${server.y}H${x + (i ? -70 : 70)}`} />
        ))}

        {([['a', a, shoreA], ['b', b, shoreB]] as const).map(([key, center, mass]) => (
          <g key={key} transform={`translate(${center.x} ${center.y})`} className="island" data-tone={key === 'a' && receiver.available === 0 && step !== 'served' ? 'exhausted' : 'isolated'}>
            <path d={mass} className="shore" data-level="1" strokeWidth={4.4 * spacing} />
            <path d={mass} className="water" strokeWidth={4.4 * spacing - 3} />
            <path d={mass} className="shore" data-level="2" strokeWidth={2 * spacing + 2} />
            <path d={mass} className="water" strokeWidth={2 * spacing - 2} />
          </g>
        ))}

        <g className="bridge" data-link={localLink ? 'up' : 'down'} data-active={active || undefined}>
          {localLink ? <path d={`M${from.x} ${from.y}L${to.x} ${to.y}`} /> : (
            <>
              <path d={`M${from.x} ${from.y}L${middle.x + gap.x} ${middle.y + gap.y}M${middle.x - gap.x} ${middle.y - gap.y}L${to.x} ${to.y}`} />
              <path className="bridge-stop" d={`M${middle.x - 8} ${middle.y - 8}l16 16m0 -16l-16 16`} />
            </>
          )}
          {!guided && <text x={middle.x + (stacked ? 14 : 0)} y={middle.y + (stacked ? 5 : -16)} textAnchor={stacked ? 'start' : 'middle'}>{localLink ? 'Local link' : 'Local link down'}</text>}
        </g>

        {landA.slice(0, receiver.soldBefore).map((cell, i) => {
          const { x, y } = place(cell, a, spacing)
          return <path key={i} d={hex} className="rescue-cell" data-phase="sold" style={{ transform: `translate(${x}px, ${y}px)` }} />
        })}
        {waiting.map((cell, i) => {
          const served = i < receiver.served
          const at = place(served ? landA[receiver.soldBefore + i]! : cell, a, spacing)
          return <g key={i} className="rescue-guest" data-served={served || undefined} style={{ transform: `translate(${at.x}px, ${at.y}px)`, transitionDelay: guided ? '0ms' : `${i * 45}ms` }}>
            <path d={hex} />
            {guided && <path d="M-3 -3a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M-5 6q0 -5 5 -5t5 5Z" fill="currentColor" stroke="none" />}
          </g>
        })}
        {cells.map(({ rightId, phase }, i) => {
          const start = place(landB[i]!, b, spacing)
          const order = movers.findIndex(cell => cell.rightId === rightId)
          const end = order < 0 ? start : place(landA[receiver.soldBefore + order]!, a, spacing)
          const at = phase === 'received' || phase === 'used' ? end : start
          const delay = phase === 'used' ? guided ? 0 : 380 + order * 45 : order * crossing.staggerMs
          return (
            <path
              key={rightId} d={hex} className="rescue-cell" data-phase={phase}
              style={{
                transform: `translate(${at.x}px, ${at.y}px)`,
                '--start': `translate(${start.x}px, ${start.y}px)`, '--leave': `translate(${from.x}px, ${from.y}px)`,
                '--enter': `translate(${to.x}px, ${to.y}px)`, '--end': `translate(${end.x}px, ${end.y}px)`,
                ...(phase === 'sending' && { animationDelay: `${delay}ms`, animationDuration: `${crossing.flightMs}ms` }),
                ...(phase === 'used' && { transitionDelay: `${delay}ms` }),
              } as CSSProperties}
            />
          )
        })}
      </svg>
      <div className="rescue-notes">
        <section aria-label={receiver.name}>
          <h3 className="display desk-name">{receiver.name}</h3>
          <p className="rescue-count" data-tone={receiver.waiting > 0 ? 'waiting' : 'served'}><b data-testid="rescue-waiting">{receiver.waiting}</b> {guided ? 'customers waiting' : 'waiting'}</p>
        </section>
        {step === 'served' && guided && !receiver.waiting ? (
          <p className="rescue-count"><b>{view.capacityCreated}</b> extra tickets created</p>
        ) : step === 'served' && !guided ? (
          <dl className="last-seat-report" aria-label="Rescue result">
            <div><dd data-tone="confirmed">{receiver.served}</dd><dt>more confirmed</dt></div>
            <div><dd>{giver.available}</dd><dt>still at {giver.name}</dt></div>
            <div><dd>{view.capacityCreated}</dd><dt>extra seats created</dt></div>
          </dl>
        ) : guided ? <p className="rescue-count"><b>{receiver.available}</b> tickets at Desk A</p> : <span />}
        <section aria-label={giver.name}>
          <h3 className="display desk-name">{giver.name}</h3>
          <p className="rescue-count"><b data-testid="rescue-spare">{giver.available}</b> {guided ? 'tickets available' : 'to spare'}</p>
        </section>
      </div>
    </div>
  )
}
