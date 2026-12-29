import { cellsFor, extentOf, landCells, offshoreCells, rightsPerCell } from './lattice'

/** The largest land and queue a branch will show, so the scale holds across every step. */
export interface BranchBounds {
  readonly id: string
  readonly plans: readonly { readonly rights: number; readonly waiting: number }[]
}

export interface BranchPlacement {
  readonly seed: number
  /** Column box in stage pixels. */
  readonly x: number
  readonly width: number
  /** Center of the land. */
  readonly cx: number
  readonly cy: number
}

export interface StageLayout {
  readonly width: number
  readonly height: number
  readonly compact: boolean
  readonly spacing: number
  readonly unit: number
  readonly offshoreDirection: number
  readonly server: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  readonly dropTop: number
  readonly fieldTop: number
  readonly labelTop: number
  readonly branches: Readonly<Record<string, BranchPlacement>>
}

export interface StageMetrics {
  readonly width: number
  readonly height: number
  readonly labelHeight: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function layoutStage({ width, height, labelHeight }: StageMetrics, bounds: readonly BranchBounds[]): StageLayout {
  const compact = width < 640
  const margin = compact ? 0 : clamp(width * 0.02, 12, 40)
  const columnWidth = Math.min((width - 2 * margin) / Math.max(1, bounds.length), 640)
  const left = (width - columnWidth * bounds.length) / 2
  const offshoreDirection = compact ? Math.PI / 2 : 0

  const serverHeight = compact ? 46 : clamp(height * 0.09, 52, 76)
  const serverWidth = compact ? 196 : clamp(width * 0.24, 236, 340)
  const serverY = serverHeight / 2 + 2
  const drop = compact ? 52 : clamp(height * 0.13, 58, 120)
  const fieldTop = serverY + serverHeight / 2 + drop
  const fieldHeight = Math.max(80, height - fieldTop - labelHeight)

  const largest = Math.max(1, ...bounds.flatMap(branch => branch.plans.map(plan => plan.rights + plan.waiting)))
  const unit = rightsPerCell(largest)
  const extents = bounds.flatMap((branch, seed) => branch.plans.map(({ rights, waiting }) => {
    const land = landCells(seed, cellsFor(rights, unit))
    return extentOf([land, offshoreCells(seed, land, cellsFor(waiting, unit), offshoreDirection)])
  }))
  // Leave room for the first shoreline contour around the outermost cells.
  const shore = 1.1
  const reach = Math.max(1, ...extents.map(({ left: l, right: r }) => Math.max(l, r))) + 0.6
  const above = Math.max(1, ...extents.map(({ top }) => top)) + shore
  const below = Math.max(1, ...extents.map(({ bottom }) => bottom)) + shore
  const spacing = Math.min(compact ? 15 : 38, (columnWidth / 2 - 4) / reach, fieldHeight / (above + below))
  const slack = Math.max(0, fieldHeight - spacing * (above + below))
  const cy = fieldTop + above * spacing + slack * 0.5

  return {
    width, height, compact, spacing, unit, offshoreDirection, fieldTop,
    server: { x: width / 2 - serverWidth / 2, y: serverY - serverHeight / 2, width: serverWidth, height: serverHeight },
    dropTop: serverY,
    labelTop: height - labelHeight,
    branches: Object.fromEntries(bounds.map((branch, seed) => [branch.id, {
      seed, cy, width: columnWidth, x: left + seed * columnWidth, cx: left + (seed + 0.5) * columnWidth,
    }])),
  }
}

export interface CableGeometry {
  /** Server side, up to the break. */
  readonly trunk: string
  /** The part that disappears when the link is cut. */
  readonly bridge: string
  /** Branch side, from the break to the land. */
  readonly stub: string
  readonly full: string
  readonly breakTop: { readonly x: number; readonly y: number }
  readonly breakBottom: { readonly x: number; readonly y: number }
}

export function cableTo({ server, dropTop, fieldTop, compact }: StageLayout, { cx, cy }: BranchPlacement): CableGeometry {
  const centerX = server.x + server.width / 2
  const straight = Math.abs(cx - centerX) < server.width / 2
  const side = Math.sign(cx - centerX)
  // Bends follow the 60 degree edges of the cells.
  const bend = compact ? 10 : 18
  const rise = bend * Math.sqrt(3)
  const start = straight
    ? `M${cx} ${server.y + server.height}`
    : `M${centerX + side * server.width / 2} ${dropTop}L${cx - side * bend} ${dropTop}L${cx} ${dropTop + rise}`
  const from = straight ? server.y + server.height : dropTop + rise
  const middle = (from + fieldTop) / 2 + (straight ? 0 : 4)
  const gap = Math.min(compact ? 11 : 20, (fieldTop - from) / 3)
  const top = middle - gap
  const bottom = middle + gap
  return {
    trunk: `${start}L${cx} ${top}`,
    bridge: `M${cx} ${top}L${cx} ${bottom}`,
    stub: `M${cx} ${bottom}L${cx} ${cy}`,
    full: `${start}L${cx} ${cy}`,
    breakTop: { x: cx, y: top },
    breakBottom: { x: cx, y: bottom },
  }
}

export interface Flight {
  readonly from: { readonly x: number; readonly y: number }
  readonly to: { readonly x: number; readonly y: number }
  readonly toBranch: string
  readonly toCell: number
  readonly delayMs: number
}

export const flightMs = 1100

/** Pair cells leaving over-allocated branches with the new cells of the others. */
export function planFlights(
  layout: StageLayout, before: Readonly<Record<string, number>>, after: Readonly<Record<string, number>>,
): readonly Flight[] {
  const ids = Object.keys(layout.branches)
  const at = (id: string, count: number, index: number) => {
    const { seed, cx, cy } = layout.branches[id]!
    const cell = landCells(seed, count)[index]!
    return { x: cx + cell.x * layout.spacing, y: cy + cell.y * layout.spacing }
  }
  const leaving: { x: number; y: number }[] = []
  const arriving: { id: string; index: number; point: { x: number; y: number } }[] = []
  for (const id of ids) {
    const old = cellsFor(before[id]!, layout.unit)
    const next = cellsFor(after[id]!, layout.unit)
    for (let index = old - 1; index >= next; index--) leaving.push(at(id, old, index))
    for (let index = old; index < next; index++) arriving.push({ id, index, point: at(id, next, index) })
  }
  const count = Math.min(leaving.length, arriving.length)
  const stagger = count > 1 ? Math.min(45, 1100 / count) : 0
  return Array.from({ length: count }, (_, i) => ({
    from: leaving[i]!, to: arriving[i]!.point, toBranch: arriving[i]!.id, toCell: arriving[i]!.index,
    delayMs: 350 + i * stagger,
  }))
}
