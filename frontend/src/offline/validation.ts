import type { EventScope, Grant, TerminalIdentity } from '../types/domain'
import type { Activation, Enrollment } from '../types/offline'

export class TerminalError extends Error {
  constructor(readonly code: 'invalid-enrollment' | 'recovery-required' | 'invalid-generation' |
    'invalid-request' | 'operation-conflict' | 'unprovisioned' | 'storage' | 'invalid-receipt',
  message: string) {
    super(message)
    this.name = 'TerminalError'
  }
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)
}

export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$/.test(value)
    && Number.isFinite(Date.parse(value))
}

function valid(value: unknown): asserts value {
  if (!value) throw new TerminalError('invalid-enrollment', 'Invalid terminal enrollment or inventory.')
}

export function sameIdentity(a: TerminalIdentity, b: TerminalIdentity): boolean {
  return a.datasetId === b.datasetId && a.branchId === b.branchId &&
    a.terminalId === b.terminalId && a.provisioningId === b.provisioningId
}

function sameScope(a: EventScope, b: EventScope): boolean {
  return a.businessEventId === b.businessEventId && a.allocationGeneration === b.allocationGeneration
}

function validateGrants(data: Omit<Enrollment, 'credential'>) {
  valid(data && isId(data.businessEventId) && Number.isSafeInteger(data.allocationGeneration)
    && data.allocationGeneration > 0 && isTimestamp(data.provisionedAt)
    && Number.isSafeInteger(data.bookingValueMinor) && data.bookingValueMinor >= 0)
  const identity = data.identity
  valid(identity && isId(identity.datasetId) && isId(identity.branchId) &&
    isId(identity.terminalId) && isId(identity.provisioningId) && Object.keys(identity).length === 4)
  valid(Array.isArray(data.grants) && data.grants.length)
  const grants = new Map<string, Grant>()
  const rights = new Map<string, string>()
  const spent = new Set<string>()
  for (const grant of data.grants) {
    valid(grant && isId(grant.grantId) && !grants.has(grant.grantId) && isTimestamp(grant.issuedAt)
      && grant.identity && sameIdentity(grant.identity, identity) && sameScope(grant, data))
    valid(Array.isArray(grant.rightIds) && grant.rightIds.length && Array.isArray(grant.consumedRightIds))
    grants.set(grant.grantId, grant)
    for (const id of grant.rightIds) {
      valid(isId(id) && !rights.has(id))
      rights.set(id, grant.grantId)
    }
    for (const id of grant.consumedRightIds) {
      valid(rights.get(id) === grant.grantId && !spent.has(id))
      spent.add(id)
    }
  }
  return { grants, rights, spent }
}

export function validateEnrollment(data: Enrollment): void {
  valid(data && typeof data.credential === 'string' && /^[A-Za-z0-9_-]{43}$/.test(data.credential))
  validateGrants(data)
}

export function validateActivation(original: Enrollment, data: Activation) {
  const initial = validateGrants(original)
  const { grants, rights, spent } = validateGrants(data)
  valid(sameIdentity(data.identity, original.identity) && sameScope(data, original)
    && data.provisionedAt === original.provisionedAt && data.bookingValueMinor === original.bookingValueMinor
    && isTimestamp(data.activatedAt) && data.lastSequence === spent.size)
  valid(initial.grants.size === grants.size && initial.rights.size === rights.size && initial.spent.size === spent.size)
  for (const [id, grant] of initial.grants) valid(grants.get(id)?.issuedAt === grant.issuedAt)
  for (const [id, grant] of initial.rights) valid(rights.get(id) === grant && spent.has(id) === initial.spent.has(id))
  valid(Array.isArray(data.inventory) && data.inventory.length > 0)
  const ids = new Set<string>()
  const labels = new Set<string>()
  for (const item of data.inventory) {
    valid(item && isId(item.rightId) && isId(item.label) && typeof item.booked === 'boolean'
      && !ids.has(item.rightId) && !labels.has(item.label))
    ids.add(item.rightId)
    labels.add(item.label)
    if (rights.has(item.rightId)) valid(item.booked === spent.has(item.rightId))
  }
  for (const id of rights.keys()) valid(ids.has(id))
  if (data.flight !== null) {
    const flight = data.flight
    valid(flight && typeof flight.airline === 'string' && isId(flight.flightNumber) &&
      isId(flight.departure) && isId(flight.destination) && Number.isSafeInteger(flight.rows) &&
      flight.rows > 0 && Array.isArray(flight.columns) && flight.columns.every(isId)
      && flight.rows * flight.columns.length === ids.size)
  }
  return { rights, grants }
}
