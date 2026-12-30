/**
 * Motion helpers for the product film. Every value is a pure function of the film
 * clock in seconds, so a frame rendered at time t is identical in live playback
 * and in frame-by-frame capture.
 */

export type Point = readonly [number, number]

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const lerp = (from: number, to: number, k: number) => from + (to - from) * k

/** Progress of `t` through [start, end], clamped to [0, 1]. */
export function span(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0
  return clamp((t - start) / (end - start))
}

/** A CSS-style cubic Bézier timing function. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (k: number) => number {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u
  const slopeX = (u: number) => (3 * ax * u + 2 * bx) * u + cx
  return k => {
    if (k <= 0) return 0
    if (k >= 1) return 1
    let u = k
    for (let i = 0; i < 8; i++) {
      const error = sampleX(u) - k
      if (Math.abs(error) < 1e-7) return sampleY(u)
      const slope = slopeX(u)
      if (Math.abs(slope) < 1e-7) break
      u -= error / slope
    }
    let low = 0
    let high = 1
    u = k
    for (let i = 0; i < 40; i++) {
      const x = sampleX(u)
      if (Math.abs(x - k) < 1e-7) break
      if (x < k) low = u
      else high = u
      u = (low + high) / 2
    }
    return sampleY(u)
  }
}

export const ease = {
  /** A long, calm settle. Used for most entrances. */
  out: cubicBezier(0.16, 1, 0.3, 1),
  /** Symmetric, for objects that travel between two resting places. */
  inOut: cubicBezier(0.65, 0, 0.35, 1),
  /** Gentle acceleration, for departures. */
  in: cubicBezier(0.55, 0, 0.8, 0.3),
  /** Slight anticipation and overshoot for a single emphasis. */
  back: cubicBezier(0.34, 1.4, 0.64, 1),
  linear: (k: number) => clamp(k),
} as const

/** Fade in over `fadeIn` from `start`, hold, then fade out over `fadeOut` before `end`. */
export function presence(t: number, start: number, end: number, fadeIn = 0.45, fadeOut = 0.4): number {
  return Math.min(ease.out(span(t, start, start + fadeIn)), 1 - ease.inOut(span(t, end - fadeOut, end)))
}

export function cubicPoint(p0: Point, p1: Point, p2: Point, p3: Point, u: number): Point {
  const v = 1 - u
  const a = v * v * v
  const b = 3 * v * v * u
  const c = 3 * v * u * u
  const d = u * u * u
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]
}

export function quadPoint(p0: Point, p1: Point, p2: Point, u: number): Point {
  const v = 1 - u
  return [v * v * p0[0] + 2 * v * u * p1[0] + u * u * p2[0], v * v * p0[1] + 2 * v * u * p1[1] + u * u * p2[1]]
}

/** A cubic curve sampled by arc length, so pulses move at an even speed. */
export class Curve {
  private readonly samples: Point[] = []
  private readonly lengths: number[] = [0]
  readonly length: number

  constructor(readonly p0: Point, readonly p1: Point, readonly p2: Point, readonly p3: Point, steps = 96) {
    for (let i = 0; i <= steps; i++) this.samples.push(cubicPoint(p0, p1, p2, p3, i / steps))
    for (let i = 1; i <= steps; i++) {
      const [x0, y0] = this.samples[i - 1]!
      const [x1, y1] = this.samples[i]!
      this.lengths.push(this.lengths[i - 1]! + Math.hypot(x1 - x0, y1 - y0))
    }
    this.length = this.lengths[steps]!
  }

  /** Point at a fraction of the total length. */
  at(fraction: number): Point {
    const target = clamp(fraction) * this.length
    let low = 0
    let high = this.lengths.length - 1
    while (high - low > 1) {
      const middle = (low + high) >> 1
      if (this.lengths[middle]! < target) low = middle
      else high = middle
    }
    const segment = this.lengths[high]! - this.lengths[low]!
    const k = segment ? (target - this.lengths[low]!) / segment : 0
    const [x0, y0] = this.samples[low]!
    const [x1, y1] = this.samples[high]!
    return [lerp(x0, x1, k), lerp(y0, y1, k)]
  }

  /** SVG path for the part of the curve between two length fractions. */
  slice(from: number, to: number, steps = 40): string {
    if (to <= from) return ''
    const points = Array.from({ length: steps + 1 }, (_, i) => this.at(lerp(from, to, i / steps)))
    return 'M' + points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')
  }

  get path(): string {
    const f = (p: Point) => `${p[0]} ${p[1]}`
    return `M${f(this.p0)}C${f(this.p1)} ${f(this.p2)} ${f(this.p3)}`
  }
}

/** Mix two #rrggbb colors and return rgba(). */
export function mix(from: string, to: string, k: number, alpha = 1): string {
  const a = parse(from)
  const b = parse(to)
  const c = a.map((value, i) => Math.round(lerp(value, b[i]!, clamp(k))))
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha.toFixed(3)})`
}

export function rgba(color: string, alpha: number): string {
  const [r, g, b] = parse(color)
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha).toFixed(3)})`
}

function parse(color: string): [number, number, number] {
  const value = Number.parseInt(color.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/** A deterministic value in [0, 1) for a given integer, used for small placement variations. */
export function hash(n: number): number {
  let x = (n + 0x9e3779b9) | 0
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}
