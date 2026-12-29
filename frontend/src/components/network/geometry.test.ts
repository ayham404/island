import { describe, expect, it } from 'vitest'
import { cellsFor, landCells, litCells, offshoreCells, rightsPerCell } from './lattice'
import { layoutStage, planFlights, type BranchBounds } from './layout'

const key = (cell: { q: number; r: number }) => `${cell.q},${cell.r}`
const bounds: readonly BranchBounds[] = [
  { id: 'amman', plans: [{ rights: 34, waiting: 26 }, { rights: 60, waiting: 0 }] },
  { id: 'irbid', plans: [{ rights: 33, waiting: 0 }, { rights: 30, waiting: 0 }] },
  { id: 'aqaba', plans: [{ rights: 33, waiting: 0 }, { rights: 10, waiting: 0 }] },
]

describe('island cells', () => {
  it.each([0, 1, 7, 34, 60, 250])('draws exactly %i connected cells', count => {
    for (const seed of [0, 1, 2]) {
      const cells = landCells(seed, count)
      const keys = new Set(cells.map(key))
      expect(keys.size).toBe(count)
      if (count < 2) continue
      const reached = new Set([key(cells[0]!)])
      const queue = [cells[0]!]
      for (let cell = queue.pop(); cell; cell = queue.pop()) {
        for (const [dq, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]] as const) {
          const next = { q: cell.q + dq, r: cell.r + dr, x: 0, y: 0 }
          if (keys.has(key(next)) && !reached.has(key(next))) { reached.add(key(next)); queue.push(next) }
        }
      }
      expect(reached.size).toBe(count)
    }
  })

  it('keeps waiting requests off the land and in a stable order', () => {
    const land = landCells(0, 34)
    const waiting = offshoreCells(0, land, 26, 0)
    const landKeys = new Set(land.map(key))
    expect(new Set(waiting.map(key)).size).toBe(26)
    expect(waiting.some(cell => landKeys.has(key(cell)))).toBe(false)
    expect(offshoreCells(0, land, 10, 0)).toEqual(waiting.slice(0, 10))
  })

  it('scales cells for large plans and fills the last cell only at exhaustion', () => {
    expect(rightsPerCell(100)).toBe(1)
    expect(rightsPerCell(100_000)).toBe(500)
    expect(cellsFor(100_000, 500)).toBe(200)
    expect(litCells(999, 1000, 10)).toBe(99)
    expect(litCells(1000, 1000, 10)).toBe(100)
  })
})

describe('stage layout', () => {
  it.each([[1300, 780], [918, 440], [358, 392]])('fits every column inside %i by %i', (width, height) => {
    const layout = layoutStage({ width, height, labelHeight: 140 }, bounds)
    expect(layout.spacing).toBeGreaterThan(5)
    for (const { x, width: column } of Object.values(layout.branches)) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x + column).toBeLessThanOrEqual(width + 0.01)
    }
  })

  it('moves one cell for each reallocated right', () => {
    const layout = layoutStage({ width: 1300, height: 780, labelHeight: 140 }, bounds)
    const flights = planFlights(layout, { amman: 34, irbid: 33, aqaba: 33 }, { amman: 60, irbid: 30, aqaba: 10 })
    expect(flights).toHaveLength(26)
    expect(flights.every(flight => flight.toBranch === 'amman')).toBe(true)
    expect(new Set(flights.map(flight => flight.toCell)).size).toBe(26)
  })
})
