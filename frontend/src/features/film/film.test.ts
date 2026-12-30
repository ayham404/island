import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Film } from './Film'
import {
  baselineDecisions, betterDecisions, delivery, input, liveArrivals, moves, outagePrefix, replayArrivals, results, testArrivals,
} from './model'
import { cubicBezier, Curve, presence, span } from './motion'
import { lines } from './Overlay'
import { cue, DURATION, FPS, sceneAt, scenes } from './timeline'

const frame = (time: number) => renderToStaticMarkup(createElement(Film, { time }))

describe('film timeline', () => {
  it('lasts 35 to 40 seconds at 60 frames per second in contiguous scenes', () => {
    expect(DURATION).toBeGreaterThanOrEqual(35)
    expect(DURATION).toBeLessThanOrEqual(40)
    expect(FPS).toBe(60)
    expect(scenes[0].start).toBe(0)
    expect(scenes.at(-1)!.end).toBe(DURATION)
    scenes.slice(1).forEach((scene, i) => expect(scene.start).toBe(scenes[i]!.end))
    for (const scene of scenes) expect(scene.end - scene.start).toBeGreaterThanOrEqual(3.4)
    expect(sceneAt(DURATION).id).toBe('brand')
  })

  it('shows one message at a time and holds each long enough to read', () => {
    for (const line of lines) expect(line.end - line.start).toBeGreaterThanOrEqual(1.4)
    lines.slice(1).forEach((line, i) => expect(line.start).toBeGreaterThanOrEqual(lines[i]!.end))
  })

  it('keeps every cue inside the film', () => {
    for (const value of Object.values(cue).flat()) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(DURATION)
    }
  })
})

describe('film numbers come from the ISLAND engine', () => {
  it('reports the Unexpected Rush results', () => {
    expect(input.currentAllocation).toEqual({ amman: 34, irbid: 33, aqaba: 33 })
    expect(results).toEqual({ waiting: 26, unused: 26, before: 74, after: 100, gain: 26, customers: 100, tickets: 100 })
  })

  it('replays the same customers in the same order with the better split', () => {
    expect(betterDecisions.map(row => row.branchId)).toEqual(baselineDecisions.map(row => row.branchId))
    expect(betterDecisions.every(row => row.confirmed)).toBe(true)
  })

  it('ends the live outage after three customers wait and counts a repeated delivery once', () => {
    expect(outagePrefix.filter(row => !row.confirmed)).toHaveLength(3)
    expect(delivery).toMatchObject({
      records: outagePrefix.length, confirmed: outagePrefix.filter(row => row.confirmed).length,
      waitlisted: 3, duplicates: 1, duplicateBookings: 0,
    })
  })

  it('moves exactly the unused tickets to the branch that ran out', () => {
    expect(moves).toHaveLength(results.unused)
    expect(moves.filter(move => move.branchId === 'irbid')).toHaveLength(3)
    expect(moves.filter(move => move.branchId === 'aqaba')).toHaveLength(23)
    expect(moves.every(move => move.receiver === 'amman')).toBe(true)
    expect(new Set(moves.map(move => move.target)).size).toBe(26)
  })

  it('schedules each decision inside its window', () => {
    const windows = [[liveArrivals, cue.sell], [testArrivals, cue.simSell], [replayArrivals, cue.replay]] as const
    for (const [rows, [start, end]] of windows) {
      expect(rows[0]!.at).toBe(start)
      expect(rows.at(-1)!.at).toBeCloseTo(end)
    }
  })
})

describe('film frames', () => {
  it('renders the same frame for the same time', () => {
    expect(frame(23.4)).toBe(frame(23.4))
    expect(frame(23.4)).not.toBe(frame(23.45))
  })

  it('labels illustrations, concepts and simulations', () => {
    expect(frame(2)).toContain('Illustration · synthetic data')
    expect(frame(19.5)).toContain('Concept preview')
    expect(frame(26.9)).toContain('Simulation · results calculated by the ISLAND engine')
    expect(frame(DURATION)).toContain('Crash-test your business before reality does.')
  })
})

describe('motion', () => {
  it('eases between the endpoints and measures curves by length', () => {
    const settle = cubicBezier(0.16, 1, 0.3, 1)
    expect(settle(0)).toBe(0)
    expect(settle(1)).toBe(1)
    expect(settle(0.5)).toBeGreaterThan(0.5)
    const curve = new Curve([0, 0], [0, 0], [100, 0], [100, 0])
    expect(curve.length).toBeCloseTo(100, 1)
    expect(curve.at(0.5)[0]).toBeCloseTo(50, 0)
    expect(span(5, 0, 10)).toBe(0.5)
    expect(presence(5, 0, 10)).toBe(1)
  })
})
