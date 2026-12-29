import type { DemoScope, LastSeatController, NetworkControl, OperatorService } from '../types/experience'
import { bookingService, connectivityService, syncService, terminalService, TerminalError } from './terminal'
import { ApiError } from './terminal-api'

async function request<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(8000)
  const response = await fetch('/api/v1/operator' + path, {
    method, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new ApiError(response.status, error?.detail?.code ?? 'operator_unavailable')
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

export const operatorService: OperatorService = {
  signIn: code => request('/session', 'POST', { code }),
  signOut: () => request('/session', 'DELETE'),
  commandCenter: (dataset, signal) => request('/datasets/' + encodeURIComponent(dataset) + '/command-center', 'GET', undefined, signal),
  recovery: (dataset, signal) => request('/datasets/' + encodeURIComponent(dataset) + '/recovery', 'GET', undefined, signal),
}

export function createLastSeatController(network?: NetworkControl): LastSeatController {
  const controller: LastSeatController = {
    initialize: () => request('/last-seat/initialize', 'POST'),
    reset: (expectedGeneration, authorizedTerminal) => request('/last-seat/reset', 'POST', {
      confirm: 'RESET_DEMO', expectedGeneration, authorizedTerminal,
    }),
    reverseOwnership: (scope: DemoScope) => controller.reset(
      scope.allocationGeneration, scope.authorizedTerminal === 'A' ? 'B' : 'A',
    ),
    // A test harness can control the browser context. A normal browser can only observe its connection.
    async disconnect() {
      await network?.setOffline(true)
      let state = await connectivityService.checkNow()
      if (state === 'CONNECTION_UNCERTAIN') state = await connectivityService.checkNow()
      if (state !== 'OFFLINE') throw new TerminalError('invalid-request', 'Disconnect the backend or the device network first.')
      return state
    },
    async reconnect() {
      await network?.setOffline(false)
      const state = await connectivityService.checkNow()
      if (state !== 'CONNECTED') throw new TerminalError('invalid-request', 'Restore the backend connection and retry.')
      return state
    },
    async request(passengerDisplayName, operationId) {
      const { identity, scope } = await terminalService.getState()
      const target = (await terminalService.getSeatAvailability()).find(right => right.label === '6C')
      if (identity?.datasetId !== 'last-seat' || !scope || !target) {
        throw new TerminalError('invalid-request', 'Activate an IS-101 terminal before requesting 6C.')
      }
      return bookingService.requestBooking({
        businessEventId: scope.businessEventId, requestedResourceId: target.rightId,
        passengerDisplayName, ...(operationId && { operationId }),
      })
    },
    synchronize: () => syncService.synchronize(),
    retry: () => syncService.retry(),
  }
  return controller
}

export const lastSeatController = createLastSeatController()
