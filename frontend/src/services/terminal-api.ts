import type { IncidentTiming, SyncBatch, SyncResult } from '../types/domain'
import type { Activation, Enrollment } from '../types/offline'
import { isTimestamp, TerminalError } from '../offline/validation'

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code)
    this.name = 'ApiError'
  }
}

async function send(path: string, credential: string, body: unknown, signal: AbortSignal, method = 'POST') {
  const response = await fetch('/api/v1' + path, {
    method, cache: 'no-store', redirect: 'error', credentials: 'omit',
    headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new ApiError(response.status, error?.detail?.code ?? 'http_error')
  }
  return response
}

export async function activate(enrollment: Enrollment, signal: AbortSignal): Promise<Activation> {
  const { identity, businessEventId, allocationGeneration, credential } = enrollment
  const result = await send('/terminals/' + encodeURIComponent(identity.terminalId) + '/activate',
    credential, { identity, businessEventId, allocationGeneration }, signal)
  return result.json()
}

export function validateReceipts(batch: SyncBatch, result: SyncResult): SyncResult {
  const invalid = () => new TerminalError('invalid-receipt', 'The server response did not acknowledge this batch.')
  if (!result || !Number.isSafeInteger(result.batchId) || result.batchId <= 0 ||
      !isTimestamp(result.receivedAt) || !Array.isArray(result.receipts) ||
      result.receipts.length !== batch.events.length) throw invalid()
  for (const [index, receipt] of result.receipts.entries()) {
    if (!receipt || receipt.eventId !== batch.events[index]?.eventId || !isTimestamp(receipt.decidedAt)) {
      throw invalid()
    }
    if (receipt.status === 'accepted' || receipt.status === 'duplicate') {
      if ('reason' in receipt) throw invalid()
    } else if ((receipt.status !== 'retryable' && receipt.status !== 'rejected') ||
        typeof receipt.reason !== 'string' || !receipt.reason) throw invalid()
  }
  return result
}

export async function deliver(credential: string, batch: SyncBatch, signal: AbortSignal): Promise<SyncResult> {
  const response = await send('/sync', credential, batch, signal)
  return validateReceipts(batch, await response.json())
}

export async function heartbeat(credential: string, terminalId: string, pending: number, signal: AbortSignal) {
  const response = await send('/terminals/' + encodeURIComponent(terminalId) + '/heartbeat',
    credential, { pending }, signal)
  if (response.status !== 204) throw new ApiError(response.status, 'invalid_heartbeat')
}

export async function reportIncident(credential: string, terminalId: string, incident: IncidentTiming, signal: AbortSignal) {
  const response = await send('/terminals/' + encodeURIComponent(terminalId) + '/incidents/' +
    encodeURIComponent(incident.incidentId), credential, {
      startedAt: incident.startedAt, recoveredAt: incident.recoveredAt,
    }, signal, 'PUT')
  if (response.status !== 204) throw new ApiError(response.status, 'invalid_incident')
}
