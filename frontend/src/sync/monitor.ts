import { liveQuery } from 'dexie'
import { checkHealth } from '../services/health'
import { ApiError } from '../services/terminal-api'
import { profile, requireActive, now } from '../offline/database'
import type { ConnectionState, ConnectivityEvent, SyncProgress, SyncStatus } from '../types/offline'
import { disconnected, drain, recordFailure, status } from './outbox'

const POLL_MS = 10_000
const MAX_BACKOFF_MS = 30_000

export class Monitor {
  private state: ConnectionState = 'CONNECTION_UNCERTAIN'
  private readonly listeners = new Set<(event: ConnectivityEvent) => void>()
  private timer: number | undefined
  private task: Promise<SyncProgress> | undefined
  private controller = new AbortController()
  private running = false
  private failures = 0
  private wakeRequested = false
  private readonly wake = () => { void this.run().catch(() => undefined) }

  getState() { return this.state }

  async checkPublicHealth() {
    this.transition(await checkHealth() === 'online' ? 'CONNECTED' : 'CONNECTION_UNCERTAIN')
    return this.state
  }

  subscribe(listener: (event: ConnectivityEvent) => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  subscribeSync(listener: (value: SyncStatus) => void) {
    const subscription = liveQuery(() => status(this.state === 'SYNCHRONIZING')).subscribe({
      next: listener, error: () => this.transition('SYNC_ERROR'),
    })
    const detach = this.subscribe(() => {
      void status(this.state === 'SYNCHRONIZING').then(listener).catch(() => undefined)
    })
    return () => { subscription.unsubscribe(); detach() }
  }

  private transition(state: ConnectionState) {
    if (this.state === state) return
    const previous = this.state
    this.state = state
    const event = { previous, state, at: now() }
    for (const listener of this.listeners) listener(event)
  }

  start() {
    if (this.running) return
    this.running = true
    window.addEventListener('online', this.wake)
    window.addEventListener('offline', this.wake)
    this.wake()
  }

  stop() {
    this.running = false
    this.wakeRequested = false
    window.removeEventListener('online', this.wake)
    window.removeEventListener('offline', this.wake)
    window.clearTimeout(this.timer)
    this.controller.abort()
    this.controller = new AbortController()
    this.transition('CONNECTION_UNCERTAIN')
  }

  notifyBooking() {
    if (!this.running || this.failures > 0) return
    if (this.task) this.wakeRequested = true
    else this.wake()
  }

  private async cycle(signal: AbortSignal): Promise<SyncProgress> {
    const current = await profile()
    requireActive(current)
    const healthy = await checkHealth(signal) === 'online'
    signal.throwIfAborted()
    if (!healthy) {
      const progress = await disconnected()
      this.failures++
      this.transition(this.failures > 1 || current.activeIncident || !navigator.onLine
        ? 'OFFLINE' : 'CONNECTION_UNCERTAIN')
      return progress
    }
    if (current.activeIncident || this.failures) this.transition('RECONNECTING')
    const result = await drain(signal, () => this.transition('SYNCHRONIZING'))
    this.failures = 0
    this.transition('CONNECTED')
    return result
  }

  run(): Promise<SyncProgress> {
    if (this.task) return this.task
    window.clearTimeout(this.timer)
    const signal = this.controller.signal
    this.task = this.lockedCycle(signal).finally(() => {
      this.task = undefined
      if (!this.running) return
      const delay = this.failures ? Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (this.failures - 1)) : POLL_MS
      this.timer = window.setTimeout(this.wake, this.wakeRequested && !this.failures ? 0 : delay)
      this.wakeRequested = false
    })
    return this.task
  }

  private async lockedCycle(signal: AbortSignal) {
    try {
      if (!navigator.locks) throw new ApiError(503, 'web_locks_unavailable')
      return await navigator.locks.request('island-terminal-outbox', { signal }, () => this.cycle(signal))
    } catch (error) {
      if (signal.aborted) throw error
      this.failures++
      this.transition('SYNC_ERROR')
      const blocked = await recordFailure(error)
      if (blocked) {
        this.stop()
        this.transition('SYNC_ERROR')
      }
      else if (error instanceof TypeError || (error instanceof ApiError && error.status >= 500) ||
          (error instanceof DOMException && error.name === 'TimeoutError')) await disconnected()
      throw error
    }
  }
}
