import { hexPath, massPath, type Cell } from '../../components/network/lattice'
import { AMBER, BoothGlyph, CheckBadge, color, MIDNIGHT, PersonGlyph, ServerGlyph, TEAL, WHITE } from './glyphs'
import {
  baseline, better, branches, cellPoint, centers, lattice, liveArrivals, moves, outagePrefix, queue,
  replayArrivals, server, SPACING, stranded, syncArrival, syncDeparture, syncedRecords, testArrivals, traffic,
  type Arrival, type BranchId, delivery,
} from './model'
import { clamp, Curve, ease, hash, lerp, mix, presence, quadPoint, rgba, span, type Point } from './motion'
import { cue } from './timeline'

export type Variant = 'real' | 'copy'

const cellShape = hexPath(SPACING, 0.9)
const serverPort: Point = [server[0], server[1] + 46]
export const cables: Readonly<Record<BranchId, Curve>> = Object.fromEntries(branches.map(({ id }) => {
  const [x] = centers[id]!
  return [id, new Curve(serverPort, [server[0], 560], [x, 585], [x, 712])]
}))

/** 0 while the cables carry traffic, 1 while they are cut. */
export function cutLevel(variant: Variant, t: number): number {
  if (variant === 'copy') return ease.out(span(t, cue.simCut, cue.simCut + 0.5))
  const first = ease.out(span(t, cue.cut, cue.cut + 0.5)) * (1 - ease.inOut(span(t, cue.rewind[0], cue.rewind[0] + 0.4)))
  const second = ease.out(span(t, cue.recut, cue.recut + 0.5)) * (1 - ease.inOut(span(t, cue.restore, cue.restore + 0.5)))
  return Math.max(first, second)
}

/** The connection stutters before it fails. A soft, deterministic flicker on the cables only. */
function flicker(t: number): number {
  const ramp = span(t, cue.flicker[0], cue.flicker[1])
  if (ramp <= 0 || ramp >= 1) return 0
  const wave = 0.5 + 0.5 * Math.sin(t * 41) * Math.cos(t * 13.7)
  return ramp * wave
}

function index<T extends { branchId: BranchId; slot: number; confirmed: boolean; at: number }>(rows: readonly T[], confirmed: boolean) {
  const map = new Map<string, number>()
  for (const row of rows) if (row.confirmed === confirmed) map.set(`${row.branchId}:${row.slot}`, row.at)
  return map
}
const liveBooked = index(liveArrivals, true)
const liveWaiting = index(liveArrivals, false)
const testBooked = index(testArrivals, true)
const testWaiting = index(testArrivals, false)
const replayBooked = index(replayArrivals, true)
const moveBySource = new Map(moves.map(move => [`${move.branchId}:${move.index}`, move]))

interface CellView {
  readonly key: string
  readonly at: Point
  readonly fill: string
  readonly stroke: string
  readonly width: number
  readonly scale: number
  readonly opacity: number
}

function available(key: string, at: Point, scale = 1, opacity = 1, warn = 0): CellView {
  return {
    key, at, scale, opacity, width: 1.3 + warn * 0.5,
    fill: warn ? mix(color.land, color.idleFill, warn) : color.land,
    stroke: warn ? mix(color.landEdge, AMBER, warn) : color.landEdge,
  }
}

function booked(key: string, at: Point, since: number, t: number, strength = 1): CellView {
  const flash = 1 - ease.out(span(t, since, since + 0.5))
  const fill = strength < 1 ? mix(color.land, TEAL, strength) : mix(TEAL, WHITE, flash * 0.55)
  return {
    key, at, fill, stroke: strength < 1 ? mix(color.landEdge, TEAL, strength) : fill,
    width: 1.3, scale: 1 + 0.22 * flash * strength, opacity: 1,
  }
}

function waiting(key: string, at: Point, since: number, t: number, opacity = 1): CellView {
  const grow = ease.back(span(t, since, since + 0.4))
  return { key, at, fill: color.waitingFill, stroke: AMBER, width: 1.8, scale: lerp(0.4, 1, grow), opacity: opacity * clamp(grow * 1.6) }
}

/** The logo core sits here. Cells gather into it at the end. */
export const markCenter: Point = [960, 418]
export const MARK_SCALE = 8.2
export function markPoint(x: number, y: number): Point {
  return [markCenter[0] + (x - 16.35) * MARK_SCALE, markCenter[1] + (y - 15.5) * MARK_SCALE]
}
const corePoint = markPoint(14.5, 17)

/** Each island first draws in on itself, then the three glide together into the mark's core. */
function converge(view: CellView, t: number, center: Point): CellView {
  if (t < cue.converge[0]) return view
  const [start, end] = cue.converge
  const gather = ease.inOut(span(t, start, start + 0.6))
  const glide = ease.inOut(span(t, start + 0.4, end))
  const spread = lerp(1, 0.4, gather) * lerp(1, 0.1, glide)
  const hub: Point = [lerp(center[0], corePoint[0], glide), lerp(center[1], corePoint[1], glide) - 46 * Math.sin(Math.PI * glide)]
  return {
    ...view,
    at: [hub[0] + (view.at[0] - center[0]) * spread, hub[1] + (view.at[1] - center[1]) * spread],
    scale: view.scale * lerp(1, 0.62, gather) * lerp(1, 0.5, glide),
    opacity: view.opacity * (1 - span(t, end - 0.28, end)),
  }
}

function realCells(id: BranchId, t: number): CellView[] {
  const count = baseline.allocation[id]!
  const land = lattice[id]!.slice(0, count)
  const [start, end] = cue.distribute
  const travel = 0.5
  const views: CellView[] = []
  land.forEach((cell, k) => {
    const depart = start + (end - start - travel) * k / Math.max(1, count - 1)
    if (t < depart) return
    const target = cellPoint(id, cell)
    const key = `r-${id}-${k}`
    if (t < depart + travel) {
      const u = ease.inOut(span(t, depart, depart + travel))
      const origin: Point = [server[0], server[1] + 30]
      views.push({ ...available(key, quadPoint(origin, [centers[id]![0], 560], target, u), lerp(0.45, 1, u)), stroke: TEAL })
      return
    }
    const at = liveBooked.get(`${id}:${k}`)
    views.push(at !== undefined && t >= at ? booked(key, target, at, t) : available(key, target, 1 + 0.15 * (1 - ease.out(span(t, depart + travel, depart + travel + 0.3)))))
  })
  queue[id]!.forEach((cell, w) => {
    const at = liveWaiting.get(`${id}:${w}`)
    if (at !== undefined && t >= at) views.push(waiting(`rq-${id}-${w}`, cellPoint(id, cell), at, t))
  })
  return views
}

function copyCells(id: BranchId, t: number): { cells: CellView[]; flying: CellView[] } {
  const count = baseline.allocation[id]!
  const land = lattice[id]!
  const [start, end] = cue.stream
  const reset = ease.inOut(span(t, cue.reset[0], cue.reset[1]))
  const cells: CellView[] = []
  const flying: CellView[] = []
  const state = (key: string, k: number, at: Point, scale = 1, opacity = 1, warn = 0): CellView => {
    const replay = replayBooked.get(`${id}:${k}`)
    if (replay !== undefined && t >= replay) return booked(key, at, replay, t)
    const test = testBooked.get(`${id}:${k}`)
    if (test !== undefined && t >= test && reset < 1) return booked(key, at, test, t, 1 - reset)
    return available(key, at, scale, opacity, warn)
  }
  for (let k = 0; k < count; k++) {
    const appear = start + 0.25 + (end - start - 0.6) * k / Math.max(1, count - 1)
    const grow = ease.back(span(t, appear, appear + 0.4))
    if (grow <= 0) continue
    const key = `c-${id}-${k}`
    const at = cellPoint(id, land[k]!)
    const move = moveBySource.get(`${id}:${k}`)
    const warn = move ? ease.out(span(t, cue.findings, cue.findings + 0.45)) : 0
    if (move && t >= move.depart) {
      if (t < move.depart + move.travel) {
        const u = ease.inOut(span(t, move.depart, move.depart + move.travel))
        const target = cellPoint(move.receiver, lattice[move.receiver]![move.target]!)
        const lift = Math.min(at[1], target[1]) - 190
        flying.push({
          key, at: quadPoint(at, [lerp(at[0], target[0], 0.5), lift], target, u), scale: 1 + 0.2 * Math.sin(u * Math.PI), opacity: 1,
          width: 2, fill: mix(color.idleFill, color.land, u), stroke: mix(AMBER, TEAL, u),
        })
      }
      continue
    }
    cells.push(state(key, k, at, lerp(0.3, 1, grow), clamp(grow * 1.5), warn))
  }
  for (const move of moves) {
    if (move.receiver !== id || t < move.depart + move.travel) continue
    const landed = move.depart + move.travel
    const at = cellPoint(id, lattice[id]![move.target]!)
    const settle = 1 - ease.out(span(t, landed, landed + 0.35))
    cells.push(state(`m-${move.branchId}-${move.index}`, move.target, at, 1 + 0.2 * settle))
  }
  queue[id]!.forEach((cell, w) => {
    const at = testWaiting.get(`${id}:${w}`)
    if (at !== undefined && t >= at && reset < 1) cells.push(waiting(`cq-${id}-${w}`, cellPoint(id, cell), at, t, 1 - reset))
  })
  return { cells, flying }
}

/** Topographic shore lines around the land, in the style of the product's islands. */
function Shore({ id, cells, tone, opacity, dashed }: { id: BranchId; cells: readonly Cell[]; tone: number; opacity: number; dashed: boolean }) {
  if (!cells.length || opacity <= 0.001) return null
  const mass = massPath(cells, SPACING)
  const coast = mix(TEAL, AMBER, tone, 0.55)
  const [x, y] = centers[id]!
  return (
    <g opacity={opacity} strokeLinejoin="round" transform={`translate(${x} ${y})`}>
      {[2.95, 1.95].map((offset, i) => (
        <g key={offset}>
          <path d={mass} fill="none" stroke={rgba(i ? TEAL : WHITE, i ? 0.085 : 0.05)} strokeWidth={2 * offset * SPACING + 1.5} />
          <path d={mass} fill={MIDNIGHT} stroke={MIDNIGHT} strokeWidth={2 * offset * SPACING - 0.5} />
        </g>
      ))}
      <path d={mass} fill="none" stroke={coast} strokeWidth={2 * SPACING + 2} strokeDasharray={dashed ? '6 7' : undefined} />
      <path d={mass} fill={MIDNIGHT} stroke={MIDNIGHT} strokeWidth={2 * SPACING - 1.5} />
    </g>
  )
}

function Cells({ views }: { views: readonly CellView[] }) {
  return views.map(view => view.opacity > 0.001 && (
    <path
      key={view.key} d={cellShape} fill={view.fill} stroke={view.stroke} strokeWidth={view.width} opacity={view.opacity}
      transform={`translate(${view.at[0].toFixed(2)} ${view.at[1].toFixed(2)}) scale(${view.scale.toFixed(3)})`}
    />
  ))
}

interface Walker { key: string; at: Point; fill: string; opacity: number; scale: number }

/** Customers arrive from beside the branch, on the side nearest their destination. */
function spawn(id: BranchId, n: number, toward?: Point): Point {
  const [x, y] = centers[id]!
  const lean = toward ? toward[0] - x : 0
  const side = Math.abs(lean) > 12 ? Math.sign(lean) : hash(n) < 0.5 ? -1 : 1
  return [x + side * (228 + 40 * hash(n + 3)), y + 30 + 90 * hash(n + 5)]
}

function arrivalWalkers(rows: readonly Arrival[], t: number, travel: number, place: (row: Arrival) => Point, prefix: string): Walker[] {
  const walkers: Walker[] = []
  for (const row of rows) {
    const u = span(t, row.at - travel, row.at)
    if (u <= 0 || u >= 1) continue
    const to = place(row)
    const from = spawn(row.branchId, row.index + prefix.length * 1000, to)
    const k = ease.out(u)
    walkers.push({
      key: `${prefix}-${row.index}`, at: quadPoint(from, [lerp(from[0], to[0], 0.3), lerp(from[1], to[1], 0.55)], to, k),
      fill: row.confirmed ? WHITE : mix(WHITE, AMBER, span(u, 0.6, 1)), opacity: clamp(u * 5) * (1 - span(u, 0.88, 1)),
      scale: lerp(1, 0.75, span(u, 0.6, 1)),
    })
  }
  return walkers
}

function placeIn(row: Arrival): Point {
  const cells = row.confirmed ? lattice[row.branchId]! : queue[row.branchId]!
  return cellPoint(row.branchId, cells[row.slot]!)
}

function realWalkers(t: number): Walker[] {
  const walkers: Walker[] = []
  for (const { id } of branches) {
    const [x, y] = centers[id]!
    const door: Point = [x + 31, y + 46]
    traffic[id]!.forEach((at, n) => {
      const u = span(t, at - 0.65, at)
      if (u <= 0 || u >= 1) return
      const from: Point = [x + 236 + 30 * hash(500 + n), y + 58 + 30 * hash(600 + n)]
      walkers.push({ key: `t-${id}-${n}`, at: quadPoint(from, [lerp(from[0], door[0], 0.5), door[1] + 14], door, ease.out(u)), fill: WHITE, opacity: clamp(u * 5) * (1 - span(u, 0.85, 1)), scale: 1 })
    })
    stranded[id]!.forEach((at, n) => {
      const slot: Point = [x - 62 + n * 25, y + 86]
      const from: Point = [x + (n % 2 ? 1 : -1) * (236 + 24 * hash(700 + n)), slot[1] - 6]
      const walk = ease.out(span(t, at - 0.75, at))
      if (walk <= 0) return
      const back = ease.in(span(t, cue.rewind[0], cue.rewind[1]))
      const fade = 1 - ease.out(span(t, cue.rewind[0], cue.rewind[0] + 0.3))
      if (fade <= 0) return
      const k = walk * (1 - 0.35 * back)
      walkers.push({
        key: `s-${id}-${n}`, at: quadPoint(from, [lerp(from[0], slot[0], 0.5), slot[1] + 50], slot, k),
        fill: mix(WHITE, AMBER, span(t, at - 0.1, at + 0.35)), opacity: clamp(walk * 5) * fade, scale: 1,
      })
    })
  }
  return [...walkers, ...arrivalWalkers(liveArrivals, t, 0.55, placeIn, 'l')]
}

function copyWalkers(t: number): Walker[] {
  if (t < cue.simSell[0] - 0.6 || t > cue.replay[1] + 0.1) return []
  return [...arrivalWalkers(testArrivals, t, 0.5, placeIn, 'tt'), ...arrivalWalkers(replayArrivals, t, 0.45, placeIn, 'rpl')]
}

function Walkers({ walkers }: { walkers: readonly Walker[] }) {
  return walkers.map(walker => (
    <g key={walker.key} opacity={walker.opacity} transform={`translate(${walker.at[0].toFixed(1)} ${walker.at[1].toFixed(1)}) scale(${walker.scale.toFixed(3)})`}>
      <PersonGlyph fill={walker.fill} />
    </g>
  ))
}

interface Pulse { key: string; at: Point; color: string; size: number }

function realPulses(t: number, inset: number): Pulse[] {
  const pulses: Pulse[] = []
  const size = inset > 0.5 ? 2.6 : 1
  for (const { id } of branches) {
    const curve = cables[id]!
    traffic[id]!.forEach((at, n) => {
      const up = span(t, at, at + 0.45)
      if (up > 0 && up < 1) pulses.push({ key: `q-${id}-${n}`, at: curve.at(1 - ease.inOut(up)), color: WHITE, size })
      const down = span(t, at + 0.5, at + 0.95)
      if (down > 0 && down < 1) pulses.push({ key: `a-${id}-${n}`, at: curve.at(ease.inOut(down)), color: TEAL, size })
    })
    const rows = outagePrefix.filter(row => row.branchId === id)
    rows.forEach((row, j) => {
      const u = span(t, syncDeparture(j, rows.length), syncArrival(j, rows.length))
      if (u > 0 && u < 1) pulses.push({ key: `y-${row.index}`, at: curve.at(1 - ease.inOut(u)), color: TEAL, size })
    })
    // The business keeps running while the copy is tested.
    if (t > cue.copy[1] && t < cue.converge[1]) {
      const period = 1.7
      const local = (t - cue.copy[1] + branches.findIndex(branch => branch.id === id) * 0.55) % period
      if (local < 0.5) pulses.push({ key: `iq-${id}`, at: curve.at(1 - ease.inOut(local / 0.5)), color: WHITE, size })
      else if (local > 0.6 && local < 1.1) pulses.push({ key: `ia-${id}`, at: curve.at(ease.inOut((local - 0.6) / 0.5)), color: TEAL, size })
    }
  }
  const resend = span(t, cue.resend[0], cue.resend[1])
  if (resend > 0 && resend < 1) pulses.push({ key: 'resend', at: cables[delivery.repeated.branchId]!.at(1 - ease.inOut(resend)), color: TEAL, size })
  return pulses
}

function Pulses({ pulses }: { pulses: readonly Pulse[] }) {
  return pulses.map(pulse => (
    <g key={pulse.key} transform={`translate(${pulse.at[0].toFixed(1)} ${pulse.at[1].toFixed(1)}) scale(${pulse.size})`}>
      <circle r={12} fill={rgba(pulse.color, 0.14)} />
      <circle r={5} fill={pulse.color} />
    </g>
  ))
}

function Cable({ curve, cut, alpha, blueprint }: { curve: Curve; cut: number; alpha: number; blueprint: boolean }) {
  const stroke = blueprint ? mix(TEAL, AMBER, cut, lerp(0.42, 0.75, cut)) : mix(WHITE, AMBER, cut, lerp(alpha, 0.72, cut))
  const dash = blueprint ? '8 8' : undefined
  if (cut < 0.002) return <path d={curve.path} fill="none" stroke={stroke} strokeWidth={2.2} strokeDasharray={dash} />
  const gap = 0.085 * cut
  const [x, y] = curve.at(0.5)
  return (
    <g fill="none" stroke={stroke} strokeWidth={2.2} strokeLinecap="round">
      <path d={curve.slice(0, 0.5 - gap)} strokeDasharray={dash} />
      <path d={curve.slice(0.5 + gap, 1)} strokeDasharray={dash} />
      <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(0.6 + 0.4 * cut).toFixed(3)})`} opacity={cut} stroke={AMBER} strokeWidth={2.6}>
        <path d="M-7 -7 L7 7 M7 -7 L-7 7" />
      </g>
    </g>
  )
}

interface Phase { start: number; end: number; text: string; tone: string }

function left(id: BranchId, t: number, rows: Map<string, number>, total: number) {
  let used = 0
  for (let k = 0; k < total; k++) {
    const at = rows.get(`${id}:${k}`)
    if (at !== undefined && t >= at) used++
  }
  return used
}

function count(map: Map<string, number>, id: BranchId, t: number) {
  let n = 0
  for (const [key, at] of map) if (key.startsWith(`${id}:`) && t >= at) n++
  return n
}

function realStatus(id: BranchId, t: number): Phase[] {
  const total = baseline.allocation[id]!
  const used = left(id, t, liveBooked, total)
  const waitingNow = count(liveWaiting, id, t)
  const [start, end] = cue.distribute
  const landed = Math.min(total, Math.max(0, Math.floor((t - start - 0.5) / ((end - start - 0.5) / Math.max(1, total - 1))) + 1))
  const { sent, total: records } = syncedRecords(id, t)
  return [
    { start: 0, end: cue.cut, text: 'Taking bookings', tone: rgba(TEAL, 0.9) },
    { start: cue.cut, end: cue.stopped, text: 'No connection', tone: AMBER },
    { start: cue.stopped, end: cue.rewind[0], text: 'Bookings stopped', tone: AMBER },
    { start: cue.distribute[0] + 0.3, end: cue.sell[0], text: `${landed} tickets`, tone: color.soft },
    {
      start: cue.sell[0], end: cue.restore,
      text: total - used > 0 ? `${total - used} tickets left` : waitingNow ? `Sold out · ${waitingNow} waiting` : 'Sold out',
      tone: total - used > 0 ? color.soft : AMBER,
    },
    { start: cue.restore, end: cue.copy[1], text: sent < records ? 'Syncing…' : 'Synced', tone: sent < records ? color.soft : TEAL },
  ]
}

function copyStatus(id: BranchId, t: number): Phase[] {
  const total = baseline.allocation[id]!
  const used = left(id, t, testBooked, total)
  const waitingNow = count(testWaiting, id, t)
  const [start, end] = cue.stream
  const appeared = Math.min(total, Math.max(0, Math.floor((t - start - 0.25) / ((end - start - 0.6) / Math.max(1, total - 1))) + 1))
  const unused = baseline.byBranch[id]!.unused
  const departed = moves.filter(move => move.branchId === id && t >= move.depart).length
  const arrived = moves.filter(move => move.receiver === id && t >= move.depart + move.travel).length
  const plan = total - departed + arrived
  const served = left(id, t, replayBooked, better.allocation[id]!)
  const findings = waitingNow ? `${waitingNow} waiting` : `${unused} unused`
  return [
    { start: cue.stream[0] + 0.3, end: cue.simSell[0], text: `${appeared} tickets`, tone: color.soft },
    {
      start: cue.simSell[0], end: cue.findings,
      text: total - used > 0 ? `${total - used} tickets left` : waitingNow ? `Sold out · ${waitingNow} waiting` : 'Sold out',
      tone: total - used > 0 ? color.soft : AMBER,
    },
    { start: cue.findings, end: cue.reset[0], text: findings, tone: AMBER },
    { start: cue.reset[0], end: cue.replay[0], text: `${plan} tickets`, tone: arrived ? TEAL : color.soft },
    { start: cue.replay[0], end: cue.gain, text: `${better.allocation[id]! - served} tickets left`, tone: color.soft },
    { start: cue.gain, end: cue.converge[0] + 0.3, text: `${served} served`, tone: TEAL },
  ]
}

function Label({ id, t, phases, fade }: { id: BranchId; t: number; phases: readonly Phase[]; fade: number }) {
  const [x, y] = centers[id]!
  const name = branches.find(branch => branch.id === id)!.name
  return (
    <g opacity={fade} textAnchor="middle">
      <text x={x} y={y + 168} className="film-branch">{name}</text>
      {phases.map(phase => {
        const opacity = presence(t, phase.start, phase.end, 0.2, 0.16)
        return opacity > 0.001 && <text key={phase.start} x={x} y={y + 206} className="film-status" fill={phase.tone} opacity={opacity}>{phase.text}</text>
      })}
    </g>
  )
}

/** One business network: the real one, or the separate copy used by Crash Test. */
export function Network({ variant, t, inset = 0 }: { variant: Variant; t: number; inset?: number }) {
  const blueprint = variant === 'copy'
  const cut = cutLevel(variant, t)
  const fadeOut = 1 - ease.inOut(span(t, cue.converge[0], cue.converge[0] + 0.5))
  // The copy's labels arrive only after the real business has moved aside, so names never overlap.
  const arrival = variant === 'copy' ? ease.out(span(t, cue.copy[0] + 0.75, cue.copy[0] + 1.2)) : 1
  const labels = (1 - span(inset, 0, 0.2)) * fadeOut * arrival
  const cableAlpha = 0.24 * (1 - 0.65 * flicker(t))
  const arrivals = syncArrivalsNear(t)

  const islands = branches.map(({ id }) => {
    if (variant === 'real') {
      const views = realCells(id, t)
      const landed = lattice[id]!.slice(0, baseline.allocation[id]!)
      return { id, views, flying: [] as CellView[], shores: [{ cells: landed, opacity: ease.out(span(t, cue.distribute[1] - 0.4, cue.distribute[1] + 0.3)) }] }
    }
    const { cells, flying } = copyCells(id, t)
    const switchK = ease.inOut(span(t, cue.move[0] + 0.3, cue.move[1]))
    const appear = ease.out(span(t, cue.stream[1] - 0.6, cue.stream[1] + 0.2))
    return {
      id, views: cells.map(view => converge(view, t, centers[id]!)), flying,
      shores: [
        { cells: lattice[id]!.slice(0, baseline.allocation[id]!), opacity: appear * (1 - switchK) * fadeOut },
        { cells: lattice[id]!.slice(0, better.allocation[id]!), opacity: appear * switchK * fadeOut },
      ],
    }
  })

  const booth = variant === 'real' ? 1 - ease.in(span(t, cue.distribute[0], cue.distribute[0] + 0.4)) : 0
  const boothTone = ease.out(span(t, cue.cut, cue.cut + 0.5)) * (1 - span(t, cue.rewind[0], cue.rewind[1]))
  const coastTone = variant === 'copy' && t > cue.gain ? cut * (1 - ease.inOut(span(t, cue.gain, cue.gain + 0.6))) : cut
  const walkers = variant === 'real' ? realWalkers(t) : copyWalkers(t)

  return (
    <g>
      <g opacity={fadeOut}>
        {branches.map(({ id }) => <Cable key={id} curve={cables[id]!} cut={cut} alpha={cableAlpha} blueprint={blueprint} />)}
        {variant === 'real' && <Pulses pulses={realPulses(t, inset)} />}
      </g>
      {islands.map(({ id, shores }) => (
        <g key={id}>{shores.map((shore, i) => <Shore key={i} id={id} cells={shore.cells} tone={coastTone} opacity={shore.opacity} dashed={blueprint} />)}</g>
      ))}
      {booth > 0.001 && branches.map(({ id }) => {
        const [x, y] = centers[id]!
        const shrink = lerp(0.55, 1, booth)
        return <g key={id} opacity={booth} transform={`translate(${x} ${y}) scale(${shrink})`}><BoothGlyph tone={boothTone} /></g>
      })}
      {islands.map(({ id, views }) => <g key={id}><Cells views={views} /></g>)}
      {variant === 'real' && branches.map(({ id }) => traffic[id]!.map((at, n) => {
        const k = span(t, at + 0.95, at + 1.6)
        if (k <= 0 || k >= 1) return null
        const [x, y] = centers[id]!
        return <g key={`${id}-${n}`} opacity={presence(t, at + 0.95, at + 1.6, 0.12, 0.25)} transform={`translate(${x} ${y - 92}) scale(${ease.back(span(t, at + 0.95, at + 1.2)).toFixed(3)})`}><CheckBadge /></g>
      }))}
      <Walkers walkers={walkers} />
      {islands.map(({ id, flying }) => <g key={id}><Cells views={flying} /></g>)}
      <g opacity={fadeOut}>
        <g transform={`translate(${server[0]} ${server[1]})`}>
          {variant === 'real' && arrivals > 0 && <circle r={lerp(66, 92, arrivals)} fill="none" stroke={rgba(TEAL, 0.5 * (1 - arrivals))} strokeWidth={2} />}
          <ServerGlyph tone={cut} blueprint={blueprint} />
        </g>
        <text x={server[0] - 92} y={server[1] + 10} textAnchor="end" className="film-node" fill={blueprint ? TEAL : color.soft} opacity={labels}>
          {blueprint ? 'Virtual copy' : 'Central server'}
        </text>
      </g>
      {branches.map(({ id }) => (
        <Label key={id} id={id} t={t} fade={labels} phases={variant === 'real' ? realStatus(id, t) : copyStatus(id, t)} />
      ))}
    </g>
  )
}

/** A soft ring around the server while synchronized records arrive. Returns ring progress, 0 when idle. */
function syncArrivalsNear(t: number): number {
  if (t < cue.sync[0] || t > cue.resend[1] + 0.4) return 0
  let latest = -Infinity
  for (const { id } of branches) {
    const rows = outagePrefix.filter(row => row.branchId === id)
    rows.forEach((_, j) => {
      const at = syncArrival(j, rows.length)
      if (at <= t) latest = Math.max(latest, at)
    })
  }
  if (t >= cue.resend[1]) latest = Math.max(latest, cue.resend[1])
  const age = t - latest
  return age >= 0 && age < 0.35 ? age / 0.35 : 0
}
