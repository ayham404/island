import { activate, ApiError } from '../services/terminal-api'
import { checkHealth } from '../services/health'
import type { Enrollment, Readiness } from '../types/offline'
import {
  db, emptyProgress, enrollmentMarker, ledger, log, now, transaction, type Profile,
} from './database'
import { TerminalError, validateActivation, validateEnrollment } from './validation'

async function shellAvailable(): Promise<boolean> {
  if (!globalThis.isSecureContext || !navigator.serviceWorker?.controller) return false
  const required = ['/index.html', '/assets/terminal.js']
  for (const element of document.querySelectorAll<HTMLLinkElement | HTMLScriptElement>(
    'script[src],link[rel="stylesheet"],link[rel="modulepreload"],link[rel="icon"]',
  )) {
    const url = new URL('src' in element ? element.src : element.href)
    if (url.origin === location.origin) required.push(url.pathname)
  }
  const keys = await caches.keys()
  for (const key of keys.filter(key => key.includes('precache'))) {
    const entries = (await (await caches.open(key)).keys()).map(request => new URL(request.url).pathname)
    if (required.every(path => entries.includes(path))) return true
  }
  return false
}

export async function getReadiness(): Promise<Readiness> {
  const [shell, storage] = await Promise.all([
    shellAvailable().catch(() => false), navigator.storage?.persisted?.().catch(() => false),
  ])
  const base: Readiness = {
    state: 'UNPROVISIONED', shellAvailable: shell, storagePersistent: storage ?? false, databaseAvailable: false,
    provisioned: false, assignedRights: 0, remainingRights: 0, pendingCount: 0,
    identity: null, scope: null, flight: null, lastSuccessfulContact: null, error: null,
  }
  try {
    const marker = localStorage.getItem(enrollmentMarker)
    return await transaction('r', async () => {
      if (!await db.profiles.count()) {
        const orphaned = marker || await db.rights.count() || await db.operations.count() ||
          await db.timeline.count() || await db.incidents.count()
        return orphaned
          ? { ...base, databaseAvailable: true, state: marker === 'stale_generation' ? 'INVALID_GENERATION'
            : 'RECOVERY_REQUIRED', error: 'Missing or interrupted enrollment.' }
          : { ...base, databaseAvailable: true }
      }
      const { current, rights, operations } = await ledger()
      return {
        ...base, databaseAvailable: true, provisioned: true,
        state: current.blocked ?? (shell ? 'OFFLINE_READY' : 'READY'),
        identity: current.identity, scope: {
          businessEventId: current.businessEventId, allocationGeneration: current.allocationGeneration,
        },
        flight: current.flight, assignedRights: current.assignedRights,
        remainingRights: rights.filter(r => r.grantId && !r.booked && !r.consumedBy).length,
        pendingCount: operations.filter(row => row.status === 'pending').length,
        lastSuccessfulContact: current.lastSuccessfulContact, error: current.error,
      }
    })
  } catch (error) {
    return { ...base, state: 'RECOVERY_REQUIRED', databaseAvailable: db.isOpen(),
      error: error instanceof TerminalError ? error.message : 'Local database unavailable.' }
  }
}

export async function provision(enrollment: Enrollment, signal: AbortSignal): Promise<Readiness> {
  validateEnrollment(enrollment)
  if ((await getReadiness()).state !== 'UNPROVISIONED') {
    throw new TerminalError('recovery-required', 'A profile already exists or requires investigation.')
  }
  if (await checkHealth(signal) !== 'online') throw new ApiError(503, 'backend_unavailable')
  // Write a non-secret marker before issuing the one-time activation. A lost reply cannot restore rights.
  await transaction('rw', async () => {
    if (localStorage.getItem(enrollmentMarker) || await db.profiles.count()) {
      throw new TerminalError('recovery-required', 'This profile is already in use.')
    }
    localStorage.setItem(enrollmentMarker, enrollment.identity.provisioningId)
  })
  try {
    const data = await activate(enrollment, signal)
    const { rights, grants } = validateActivation(enrollment, data)
    const current: Profile = {
      id: 'terminal', identity: data.identity, credential: enrollment.credential,
      businessEventId: data.businessEventId, allocationGeneration: data.allocationGeneration,
      provisionedAt: data.provisionedAt, activatedAt: data.activatedAt, flight: data.flight,
      bookingValueMinor: data.bookingValueMinor, grantIds: [...grants.keys()],
      inventoryCount: data.inventory.length, assignedRights: rights.size,
      initialSequence: data.lastSequence, lastSequence: data.lastSequence,
      lastSuccessfulContact: now(), activeIncident: null, blocked: null, error: null, progress: emptyProgress(),
    }
    await transaction('rw', async () => {
      await db.profiles.add(current)
      await db.rights.bulkAdd(data.inventory.map(item => ({
        rightId: item.rightId, booked: item.booked, label: item.label,
        grantId: rights.get(item.rightId) ?? null, consumedBy: null,
      })))
      await log({ type: 'TERMINAL_PROVISIONED' })
      await log({
        type: 'RESOURCES_ALLOCATED',
        rightIds: data.inventory.filter(item => !item.booked && rights.has(item.rightId)).map(item => item.rightId),
      })
      await ledger()
    })
    await navigator.storage?.persist?.().catch(() => false)
    return getReadiness()
  } catch (error) {
    if (error instanceof ApiError && error.code === 'stale_generation') {
      localStorage.setItem(enrollmentMarker, 'stale_generation')
      throw new TerminalError('invalid-generation', 'The enrollment belongs to an old generation.')
    }
    throw new TerminalError('recovery-required', 'Activation could not be completed. Contact the operator.')
  }
}
