import { branchFrame, totalsFrame, type BranchFrame, type TotalsFrame, type Track } from './track'

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'finished'
export const playbackSpeeds = [0.5, 1, 2, 4] as const
export type PlaybackSpeed = (typeof playbackSpeeds)[number]

export interface PlaybackFrame {
  readonly status: PlaybackStatus
  /** Sequence of the last visible event. */
  readonly cursor: number
  /** Share of the outage that has passed, from 0 to 1. */
  readonly progress: number
  readonly minute: number
  /** Share of the whole playback, including the recovery when there is one. */
  readonly share: number
  /** Operations delivered to the server. Null until the connection returns. */
  readonly delivered: number | null
}

export interface FrameScheduler {
  request(callback: (time: number) => void): number
  cancel(handle: number): void
}

const browserFrames: FrameScheduler = {
  request: callback => window.requestAnimationFrame(callback),
  cancel: handle => window.cancelAnimationFrame(handle),
}

const introMs = 2000
const outroMs = 700
// How long the restored link shows before the first delivery.
const reconnectMs = 900
const deliveryMs = 5200
const settleMs = 900
// A background tab stops animation frames. Cap one step so playback resumes where it left off.
const longestStepMs = 100

function runLength(requests: number): number {
  return requests === 0 ? 2500 : Math.min(9500, Math.max(6000, 5500 + requests * 35))
}

/** What happens after the connection returns. Counted in deliveries, not in outage minutes. */
export interface RecoverySchedule {
  readonly deliveries: number
  /** Number of deliveries after which each branch has nothing left to send. */
  readonly completeAt: Readonly<Record<string, number>>
}

export interface PlaybackOptions {
  readonly recovery?: RecoverySchedule
  readonly speed?: PlaybackSpeed
  /** Stop on the last moment of the outage instead of showing the restored link. */
  readonly holdOutage?: boolean
  readonly frames?: FrameScheduler
}

/**
 * Advances a cursor through one track. It owns the only animation frame loop and
 * never touches results, so speed, pausing and seeking cannot change an outcome.
 */
export class Playback {
  readonly durationMs: number
  private readonly runMs: number
  private readonly recovery: RecoverySchedule | null
  private readonly restoredMs: number
  private readonly frames: FrameScheduler
  private readonly holdOutage: boolean
  private readonly listeners = new Set<() => void>()
  private readonly branchCache = new Map<string, BranchFrame>()
  private totalsCache: { cursor: number; value: TotalsFrame } | null = null
  private elapsed = 0
  private lastTime: number | null = null
  private handle: number | null = null
  private rate: PlaybackSpeed
  private frame: PlaybackFrame

  constructor(readonly track: Track, options: PlaybackOptions = {}) {
    this.runMs = runLength(track.requestCount)
    this.recovery = options.recovery ?? null
    this.restoredMs = introMs + this.runMs + outroMs
    this.durationMs = this.restoredMs + (this.recovery ? reconnectMs + deliveryMs + settleMs : 0)
    this.rate = options.speed ?? 1
    this.holdOutage = options.holdOutage ?? false
    this.frames = options.frames ?? browserFrames
    this.frame = this.compute('idle')
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getFrame = (): PlaybackFrame => this.frame

  get speed(): PlaybackSpeed {
    return this.rate
  }

  /** Reference stays the same until this branch actually changes. */
  branch(id: string): BranchFrame {
    const next = this.afterRestore(id, branchFrame(this.track, id, this.frame.cursor))
    const cached = this.branchCache.get(id)
    if (cached && cached.status === next.status && cached.link === next.link &&
        cached.confirmed === next.confirmed && cached.waitlisted === next.waitlisted) return cached
    this.branchCache.set(id, next)
    return next
  }

  private afterRestore(id: string, frame: BranchFrame): BranchFrame {
    const { delivered } = this.frame
    if (!this.recovery || delivered === null) return frame
    const link = delivered >= (this.recovery.completeAt[id] ?? 0) ? 'recovered' : delivered === 0 ? 'reconnecting' : 'synchronizing'
    return { ...frame, link, status: link }
  }

  totals(): TotalsFrame {
    const { cursor } = this.frame
    if (this.totalsCache?.cursor !== cursor) {
      this.totalsCache = { cursor, value: totalsFrame(this.track, cursor) }
    }
    return this.totalsCache.value
  }

  play(): void {
    if (this.frame.status === 'playing') return
    if (this.frame.status === 'finished') this.elapsed = 0
    this.lastTime = null
    this.publish('playing')
    this.schedule()
  }

  pause(): void {
    if (this.frame.status !== 'playing') return
    this.stop()
    this.publish('paused')
  }

  toggle(): void {
    if (this.frame.status === 'playing') this.pause()
    else this.play()
  }

  restart(): void {
    this.stop()
    this.elapsed = 0
    this.lastTime = null
    this.publish('playing')
    this.schedule()
  }

  skip(): void {
    this.stop()
    this.elapsed = this.durationMs
    this.publish('finished')
  }

  /** Jump to a share of the outage. Keeps playing if it was playing. */
  seek(progress: number): void {
    const share = Math.min(1, Math.max(0, progress))
    if (share === 1) {
      this.skip()
      return
    }
    this.elapsed = share === 0 ? 0 : introMs + share * this.runMs
    this.publish(this.frame.status === 'playing' ? 'playing' : share === 0 ? 'idle' : 'paused')
  }

  /** Jump to a share of the whole playback, recovery included. */
  seekShare(share: number): void {
    const next = Math.min(1, Math.max(0, share))
    if (next === 1) return this.skip()
    this.elapsed = next * this.durationMs
    this.publish(this.frame.status === 'playing' ? 'playing' : next === 0 ? 'idle' : 'paused')
  }

  /** Where one emitted event sits on the whole playback. */
  shareOfEvent({ sequence, position }: { readonly sequence: number; readonly position: number }): number {
    const { introEnd, outageEnd } = this.track
    if (sequence >= outageEnd) return this.restoredMs / this.durationMs
    const at = sequence <= introEnd
      ? (introEnd <= 1 ? 0 : introMs * 0.7 * (sequence - 1) / (introEnd - 1))
      : introMs + position * this.runMs
    // One millisecond later, so rounding never lands just before the event.
    return Math.min(1, (at + 1) / this.durationMs)
  }

  shareOfDelivery(count: number): number {
    if (!this.recovery || this.recovery.deliveries === 0) return 1
    return Math.min(1, (this.restoredMs + reconnectMs + deliveryMs * count / this.recovery.deliveries + 1) / this.durationMs)
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.rate = speed
  }

  dispose(): void {
    this.stop()
    this.listeners.clear()
  }

  private stop(): void {
    if (this.handle !== null) this.frames.cancel(this.handle)
    this.handle = null
  }

  private schedule(): void {
    this.handle = this.frames.request(this.tick)
  }

  private readonly tick = (time: number): void => {
    const step = this.lastTime === null ? 0 : Math.min(longestStepMs, Math.max(0, time - this.lastTime))
    this.lastTime = time
    this.elapsed = Math.min(this.durationMs, this.elapsed + step * this.rate)
    if (this.elapsed >= this.durationMs) {
      this.handle = null
      this.publish('finished')
      return
    }
    // Schedule first: a listener may pause or dispose this playback while publishing.
    this.schedule()
    this.publish('playing')
  }

  private publish(status: PlaybackStatus): void {
    const next = this.compute(status)
    const { frame } = this
    if (next.status === frame.status && next.cursor === frame.cursor && next.share === frame.share) return
    this.frame = next
    for (const listener of [...this.listeners]) listener()
  }

  private compute(status: PlaybackStatus): PlaybackFrame {
    const { track, elapsed } = this
    const { introEnd, requestCount, requestEnd, durationMinutes } = track
    const share = elapsed / this.durationMs
    if (elapsed >= this.restoredMs) {
      const cursor = this.holdOutage ? track.outageEnd - 1 : track.lastSequence
      const passed = (elapsed - this.restoredMs - reconnectMs) / deliveryMs
      const delivered = this.recovery && Math.floor(this.recovery.deliveries * Math.min(1, Math.max(0, passed)))
      return { status, cursor, progress: 1, minute: durationMinutes, share, delivered }
    }
    if (elapsed < introMs) {
      // Reveal the outage and each isolation in emitted order, then hold briefly.
      const revealed = Math.min(1, elapsed / (introMs * 0.7))
      return { status, cursor: 1 + Math.floor((introEnd - 1) * revealed), progress: 0, minute: 0, share, delivered: null }
    }
    const progress = Math.min(1, (elapsed - introMs) / this.runMs)
    const arrived = Math.min(requestCount, Math.floor(progress * requestCount))
    return {
      status, progress, share, delivered: null,
      cursor: arrived === 0 ? introEnd : requestEnd[arrived - 1]!,
      minute: Math.floor(progress * durationMinutes),
    }
  }
}
