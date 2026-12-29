/**
 * Geometry for islands. Every landmass is a run of hexagonal cells taken from one
 * lattice, ordered from the center outward. Units are cell spacings, so the caller
 * decides the pixel size and every branch shares the same scale.
 */
export interface Cell {
  readonly q: number
  readonly r: number
  readonly x: number
  readonly y: number
}

export interface Extent {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

const rowHeight = Math.sqrt(3) / 2
/** Circumradius of a cell when neighbors are one unit apart. */
export const cellRadius = 1 / Math.sqrt(3)

/** A smooth radial bias gives each branch its own coastline and keeps the land connected. */
function coast(seed: number, angle: number): number {
  return 1 + 0.13 * Math.sin(2 * angle + seed * 2.1) + 0.08 * Math.sin(3 * angle + seed * 4.7)
}

function hexDistance(q: number, r: number): number {
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2
}

function ring(radius: number): Cell[] {
  const cells: Cell[] = []
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      if (hexDistance(q, r) <= radius) cells.push({ q, r, x: q + r / 2, y: r * rowHeight })
    }
  }
  return cells
}

function ordered(cells: Cell[], score: (cell: Cell) => number): Cell[] {
  return cells
    .map(cell => ({ cell, score: score(cell) }))
    .sort((a, b) => a.score - b.score || a.cell.r - b.cell.r || a.cell.q - b.cell.q)
    .map(entry => entry.cell)
}

function radiusFor(count: number): number {
  return Math.ceil(Math.sqrt(count) * 0.75) + 3
}

const landCache = new Map<string, readonly Cell[]>()

export function landCells(seed: number, count: number): readonly Cell[] {
  const key = `${seed}:${count}`
  const cached = landCache.get(key)
  if (cached) return cached
  const cells = ordered(ring(radiusFor(count)), ({ x, y }) => Math.hypot(x, y) / coast(seed, Math.atan2(y, x)))
    .slice(0, count)
  landCache.set(key, cells)
  return cells
}

/** Waiting requests gather offshore on one side, separated from the land by open water. */
export function offshoreCells(seed: number, land: readonly Cell[], count: number, direction: number): readonly Cell[] {
  if (count === 0) return []
  const shore = new Set<string>()
  for (const { q, r } of land) {
    for (const [dq, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]] as const) {
      shore.add(`${q + dq},${r + dr}`)
    }
  }
  const candidates = ring(radiusFor(land.length + count) + 5).filter(({ q, r }) => !shore.has(`${q},${r}`))
  return ordered(candidates, ({ x, y }) => {
    const angle = Math.atan2(y, x)
    return Math.hypot(x, y) / coast(seed, angle) + 2.4 * (1 - Math.cos(angle - direction))
  }).slice(0, count)
}

export function extentOf(groups: readonly (readonly Cell[])[]): Extent {
  let left = 0
  let right = 0
  let top = 0
  let bottom = 0
  for (const { x, y } of groups.flat()) {
    left = Math.max(left, -x)
    right = Math.max(right, x)
    top = Math.max(top, -y)
    bottom = Math.max(bottom, y)
  }
  return { left: left + 0.5, right: right + 0.5, top: top + cellRadius, bottom: bottom + cellRadius }
}

/** Outline of one pointy-top cell in pixels, centered on the origin. */
export function hexPath(spacing: number, scale = 1): string {
  const radius = cellRadius * spacing * scale
  const points = Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI / 3 * i - Math.PI / 2
    return `${(radius * Math.cos(angle)).toFixed(2)} ${(radius * Math.sin(angle)).toFixed(2)}`
  })
  return `M${points.join('L')}Z`
}

/** All cells as one path, used for the shoreline contours. */
export function massPath(cells: readonly Cell[], spacing: number): string {
  const radius = cellRadius * spacing
  const corners = Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI / 3 * i - Math.PI / 2
    return [radius * Math.cos(angle), radius * Math.sin(angle)] as const
  })
  return cells.map(({ x, y }) => `M${corners
    .map(([dx, dy]) => `${(x * spacing + dx).toFixed(1)} ${(y * spacing + dy).toFixed(1)}`)
    .join('L')}Z`).join('')
}

/** Rights represented by one cell, so large plans stay legible and cheap to draw. */
export function rightsPerCell(largest: number, limit = 260): number {
  for (let scale = 1; ; scale *= 10) {
    for (const step of [1, 2, 5]) {
      if (largest / (step * scale) <= limit) return step * scale
    }
  }
}

export function cellsFor(count: number, unit: number): number {
  return Math.ceil(count / unit)
}

/** A branch lights its last cell only when its last right is used. */
export function litCells(confirmed: number, allocation: number, unit: number): number {
  return confirmed === allocation ? cellsFor(allocation, unit) : Math.floor(confirmed / unit)
}
