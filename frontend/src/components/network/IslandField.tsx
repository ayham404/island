import { memo, useMemo, type CSSProperties, type ReactNode } from 'react'
import { cellsFor, hexPath, landCells, litCells, massPath, offshoreCells } from './lattice'

type CellState = 'free' | 'used' | 'idle' | 'waiting' | 'stale' | 'empty'

interface CellProps {
  readonly path: string
  readonly x: number
  readonly y: number
  readonly state: CellState
  readonly delayMs: number | null
}

const HexCell = memo(function HexCell({ path, x, y, state, delayMs }: CellProps) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
      <path
        d={path} className="cell" data-state={state}
        {...(delayMs !== null && { 'data-arriving': '', style: { animationDelay: `${delayMs}ms` } })}
      />
    </g>
  )
})

export interface IslandFieldProps {
  readonly seed: number
  readonly spacing: number
  readonly unit: number
  readonly allocation: number
  readonly confirmed: number
  readonly waitlisted: number
  readonly offshoreDirection: number
  readonly tone: 'steady' | 'isolated' | 'warning' | 'exhausted' | 'stale' | 'empty'
  readonly markIdle?: boolean
  /** Landing time for each newly added cell, by index. */
  readonly arrivals?: ReadonlyMap<number, number> | null
  /** Drawn on the water, under the shoreline. */
  readonly children?: ReactNode
}

/** One island centered on the origin. One cell stands for `unit` booking rights. */
export const IslandField = memo(function IslandField({
  seed, spacing, unit, allocation, confirmed, waitlisted, offshoreDirection, tone, markIdle = false, arrivals = null, children,
}: IslandFieldProps) {
  const landCount = cellsFor(allocation, unit)
  const land = landCells(seed, landCount)
  const waitingCount = cellsFor(waitlisted, unit)
  // Order is stable as the queue grows, because later cells only extend the list.
  const waiting = useMemo(
    () => offshoreCells(seed, land, waitingCount, offshoreDirection),
    [seed, land, waitingCount, offshoreDirection],
  )
  const mass = useMemo(() => massPath(land, spacing), [land, spacing])
  const cell = useMemo(() => hexPath(spacing, 0.9), [spacing])
  const lit = litCells(confirmed, allocation, unit)
  const resting: CellState = tone === 'stale' ? 'stale' : tone === 'empty' ? 'empty' : markIdle ? 'idle' : 'free'
  const outerContours = [2.95, 1.95]
  const alarmed = tone === 'isolated' || tone === 'exhausted'

  return (
    <g className="island" data-tone={tone}>
      {land.length > 0 && outerContours.map((offset, i) => (
        <g key={offset}>
          <path d={mass} className="shore" data-level={i} strokeWidth={2 * offset * spacing + 1.5} />
          <path d={mass} className="water" strokeWidth={2 * offset * spacing - 0.5} />
        </g>
      ))}
      {/* One ripple when the island is cut off, and one when it runs dry. */}
      {alarmed && <path key={tone} d={mass} className="ripple" style={{ '--from': `${2 * spacing}px`, '--to': `${6.4 * spacing}px` } as CSSProperties} />}
      {children}
      {land.length > 0 ? (
        <>
          <path d={mass} className="shore" data-level={2} strokeWidth={2 * spacing + 1.5} />
          <path d={mass} className="water" strokeWidth={2 * spacing - 1.5} />
        </>
      ) : <path d={hexPath(spacing * 2.4)} className="barren" />}
      {land.map(({ x, y }, index) => (
        <HexCell
          key={index} path={cell} x={x * spacing} y={y * spacing}
          state={index < lit ? 'used' : resting} delayMs={arrivals?.get(index) ?? null}
        />
      ))}
      {waiting.map(({ q, r, x, y }) => (
        <HexCell key={`${q},${r}`} path={cell} x={x * spacing} y={y * spacing} state="waiting" delayMs={null} />
      ))}
    </g>
  )
})
