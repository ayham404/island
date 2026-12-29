export type SequenceStatus = 'playing' | 'paused' | 'finished'

export interface SequenceFrame {
  readonly beat: number
  readonly status: SequenceStatus
}

export interface Timers {
  now(): number
  set(callback: () => void, ms: number): number
  clear(handle: number): void
}

const browserTimers: Timers = {
  now: () => performance.now(),
  set: (callback, ms) => window.setTimeout(callback, ms),
  clear: handle => window.clearTimeout(handle),
}

/**
 * Steps through a fixed list of moments. It only says which moment is showing,
 * so pausing, replaying or stepping can never change an outcome.
 */
export class Sequence {
  private frame: SequenceFrame
  private readonly listeners = new Set<() => void>()
  private handle: number | null = null
  private startedAt = 0
  private remaining = 0

  /** `holds[i]` is how long moment `i` stays before the next one. The last moment stays. */
  constructor(private readonly holds: readonly number[], private readonly timers: Timers = browserTimers) {
    this.frame = { beat: 0, status: holds.length === 0 ? 'finished' : 'paused' }
    this.remaining = holds[0] ?? 0
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getFrame = (): SequenceFrame => this.frame

  play(): void {
    if (this.frame.status !== 'paused') return
    this.publish({ ...this.frame, status: 'playing' })
    this.schedule()
  }

  pause(): void {
    if (this.frame.status !== 'playing') return
    this.remaining = Math.max(0, this.remaining - (this.timers.now() - this.startedAt))
    this.stop()
    this.publish({ ...this.frame, status: 'paused' })
  }

  /** Pause, resume, or replay a finished sequence. */
  toggle(): void {
    if (this.frame.status === 'playing') this.pause()
    else if (this.frame.status === 'paused') this.play()
    else this.restart()
  }

  restart(): void {
    this.show(0)
    this.play()
  }

  /** Show one moment and stop there. */
  show(beat: number): void {
    this.stop()
    const next = Math.min(this.holds.length, Math.max(0, beat))
    this.remaining = this.holds[next] ?? 0
    this.publish({ beat: next, status: next === this.holds.length ? 'finished' : 'paused' })
  }

  dispose(): void {
    this.stop()
    this.listeners.clear()
  }

  private schedule(): void {
    this.startedAt = this.timers.now()
    this.handle = this.timers.set(this.advance, this.remaining)
  }

  private readonly advance = (): void => {
    this.handle = null
    const beat = this.frame.beat + 1
    const finished = beat >= this.holds.length
    this.remaining = this.holds[beat] ?? 0
    this.publish({ beat, status: finished ? 'finished' : 'playing' })
    if (!finished) this.schedule()
  }

  private stop(): void {
    if (this.handle !== null) this.timers.clear(this.handle)
    this.handle = null
  }

  private publish(frame: SequenceFrame): void {
    if (frame.beat === this.frame.beat && frame.status === this.frame.status) return
    this.frame = frame
    for (const listener of [...this.listeners]) listener()
  }
}
