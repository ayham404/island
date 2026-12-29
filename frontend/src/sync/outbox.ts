import {
  db, emptyProgress, ledger, log, now, pending, profile, requireActive, transaction, type Profile,
} from '../offline/database'
import { TerminalError } from '../offline/validation'
import { ApiError, deliver, heartbeat, reportIncident } from '../services/terminal-api'
import type { SyncResult } from '../types/domain'
import type { OutboxEntry, SyncProgress, SyncStatus } from '../types/offline'

export async function status(sending: boolean): Promise<SyncStatus> {
  return transaction('r', async () => {
    const current = await db.profiles.get('terminal')
    return {
      ...(current?.progress ?? emptyProgress()), pending: await pending().count(), sending,
      error: current?.error ?? null, lastSuccessfulContact: current?.lastSuccessfulContact ?? null,
    }
  })
}

export async function disconnected() {
  return transaction('rw', async () => {
    const current = await profile()
    requireActive(current)
    if (!current.activeIncident) {
      const incidentId = crypto.randomUUID()
      const startedAt = now()
      current.activeIncident = incidentId
      await db.incidents.add({ incidentId, startedAt, recoveredAt: null, reported: false })
      await log({ type: 'CONNECTIVITY_LOST', incidentId, at: startedAt })
      await log({ type: 'ISLAND_MODE_ACTIVATED', incidentId, at: startedAt })
      await db.profiles.put(current)
    }
    return emptyProgress(await pending().count())
  })
}

async function connected() {
  await transaction('rw', async () => {
    const current = await profile()
    current.lastSuccessfulContact = now()
    const incidentId = current.activeIncident
    if (incidentId) {
      const incident = await db.incidents.get(incidentId)
      if (!incident) throw new TerminalError('recovery-required', 'An outage record is missing.')
      const recoveredAt = current.lastSuccessfulContact
      await db.incidents.put({ ...incident, recoveredAt, reported: false })
      await log({ type: 'CONNECTIVITY_RESTORED', incidentId, at: recoveredAt })
      current.activeIncident = null
    }
    await db.profiles.put(current)
  })
}

async function sendIncidents(current: Profile, signal: AbortSignal) {
  for (const incident of await db.incidents.toArray()) {
    if (incident.reported || !incident.recoveredAt) continue
    await reportIncident(current.credential, current.identity.terminalId, incident, signal)
    await db.incidents.update(incident.incidentId, { reported: true })
  }
}

async function applyReceipts(batch: OutboxEntry[], response: SyncResult, progress: SyncProgress) {
  return transaction('rw', async () => {
    const current = await profile()
    const counts = { ...progress }
    for (const [i, receipt] of response.receipts.entries()) {
      const operationId = batch[i]!.event.eventId
      const row = await db.operations.get(operationId)
      if (!row || row.status !== 'pending' || row.event.sequence !== batch[i]!.event.sequence) {
        throw new TerminalError('recovery-required', 'The outbox changed during synchronization.')
      }
      counts[receipt.status]++
      const status = receipt.status === 'rejected' ? 'rejected' : receipt.status === 'retryable' ? 'pending' : 'synced'
      await db.operations.put({ ...row, status, receipt, batchId: response.batchId, receivedAt: response.receivedAt })
      if (receipt.status === 'retryable') continue
      const type = receipt.status === 'accepted' ? 'OPERATION_ACKNOWLEDGED'
        : receipt.status === 'duplicate' ? 'DUPLICATE_RECONCILED' : 'OPERATION_REJECTED'
      await log({ type, operationId, receipt, receivedAt: response.receivedAt })
      if (receipt.status === 'rejected' && ['invalid_generation', 'wrong_business_event'].includes(receipt.reason)) {
        current.blocked = 'INVALID_GENERATION'
        current.error = receipt.reason
        await log({ type: 'INVALID_GENERATION', reason: receipt.reason })
      }
    }
    counts.pending = await pending().count()
    current.lastSuccessfulContact = now()
    current.progress = counts
    await db.profiles.put(current)
    await log({ type: 'SYNC_PROGRESS', progress: counts })
    return counts
  })
}

export async function recordFailure(error: unknown) {
  const code = error instanceof ApiError || error instanceof TerminalError ? error.code
    : error instanceof Error ? error.name : 'sync_failed'
  const blocked = code === 'stale_generation' || code === 'invalid-generation' ? 'INVALID_GENERATION'
    : (error instanceof ApiError && [401, 403, 409, 422].includes(error.status)) ||
      code === 'recovery-required' ? 'RECOVERY_REQUIRED' : null
  await transaction('rw', async () => {
    const current = await db.profiles.get('terminal')
    if (!current || current.blocked) return
    if (current.error !== code) await log({ type: blocked ?? 'SYNC_ERROR', reason: code })
    current.error = code
    current.blocked = blocked
    await db.profiles.put(current)
  })
  return blocked
}

export async function drain(signal: AbortSignal, onSending: () => void): Promise<SyncProgress> {
  const { current } = await transaction('r', ledger)
  requireActive(current)
  const { credential, identity } = current
  await heartbeat(credential, identity.terminalId, await pending().count(), signal)
  await connected()
  await sendIncidents(current, signal)
  let progress = emptyProgress(await pending().count())
  if (!progress.pending) {
    if (current.error) await db.profiles.update('terminal', { error: null })
    return progress
  }
  onSending()
  await transaction('rw', async () => {
    await db.profiles.update('terminal', { progress })
    await log({ type: 'SYNC_STARTED', progress })
  })
  while (progress.pending) {
    signal.throwIfAborted()
    const entries = await pending().limit(100).toArray()
    if (!entries.length) break
    progress = { ...progress, attempted: progress.attempted + entries.length }
    await db.profiles.update('terminal', { progress })
    const response = await deliver(credential, { identity, events: entries.map(row => row.event) }, signal)
    progress = await applyReceipts(entries, response, progress)
    requireActive(await profile())
    if (progress.retryable) throw new ApiError(503, 'sequence_gap')
  }
  await heartbeat(credential, identity.terminalId, await pending().count(), signal)
  await transaction('rw', async () => {
    await db.profiles.update('terminal', { error: null, lastSuccessfulContact: now() })
    await log({ type: 'SYNC_COMPLETED', progress })
  })
  return progress
}
