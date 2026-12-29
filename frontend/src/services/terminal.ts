import { availability, bookingById, bookings, estimate, recordBooking, snapshot } from '../offline/booking'
import { db, transaction } from '../offline/database'
import { getReadiness, provision } from '../offline/enrollment'
import { TerminalError } from '../offline/validation'
import { Monitor } from '../sync/monitor'
import { status } from '../sync/outbox'
import type {
  BookingService, ConnectivityService, RecoveryService, SurvivalService, SyncService, TerminalService,
} from '../types/services'
import type { Readiness } from '../types/offline'

export type * from '../types/offline'
export type {
  BookingService, ConnectivityService, RecoveryService, SurvivalService, SyncService, TerminalService,
} from '../types/services'
export { TerminalError } from '../offline/validation'
export { ApiError } from './terminal-api'

const monitor = new Monitor()
let provisioning = false

async function getState(): Promise<Readiness> {
  const readiness = await getReadiness()
  return provisioning ? { ...readiness, state: 'PROVISIONING' } : readiness
}

export const bookingService: BookingService = {
  async requestBooking(input) {
    const result = await recordBooking(input)
    if (result.status === 'pending') monitor.notifyBooking()
    return result
  },
  getRecentBookings: (limit = 20) => bookings('all', limit),
  getWaitlistedRequests: () => bookings('waitlisted'),
  getBookingById: bookingById,
}

export const terminalService: TerminalService = {
  async start() {
    const state = await getState()
    if (state.state === 'READY' || state.state === 'OFFLINE_READY') monitor.start()
    return state
  },
  stop: () => monitor.stop(),
  getState,
  async provision(enrollment) {
    if (provisioning) throw new TerminalError('recovery-required', 'Activation already in progress.')
    provisioning = true
    try {
      const state = await provision(enrollment, new AbortController().signal)
      if (state.state === 'READY' || state.state === 'OFFLINE_READY') monitor.start()
      return state
    } finally {
      provisioning = false
    }
  },
  getAssignedRights: () => availability(true),
  getSeatAvailability: () => availability(false),
  snapshot,
  async confirmBooking() {
    const state = await getState()
    if (!state.scope) throw new TerminalError('unprovisioned', 'No active business event.')
    return (await bookingService.requestBooking({ businessEventId: state.scope.businessEventId })).event
  },
  synchronize: () => monitor.run(),
}

export const connectivityService: ConnectivityService = {
  getState: () => monitor.getState(),
  subscribe: listener => monitor.subscribe(listener),
  async checkNow() {
    if ((await getState()).state === 'UNPROVISIONED') {
      return monitor.checkPublicHealth()
    }
    await monitor.run().catch(() => undefined)
    return monitor.getState()
  },
}

export const syncService: SyncService = {
  getStatus: () => status(monitor.getState() === 'SYNCHRONIZING'),
  getPendingOperations: () => bookings('pending'),
  synchronize: () => monitor.run(),
  retry: () => monitor.run(),
  subscribe: listener => monitor.subscribeSync(listener),
}

export const recoveryService: RecoveryService = {
  getTimeline: () => transaction('r', () => db.timeline.orderBy('sequence').toArray()),
}

export const survivalService: SurvivalService = { getEstimate: estimate }
