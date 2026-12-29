import { describe, expect, it, vi } from 'vitest'
import type { SyncBatch, SyncResult } from '../types/domain'
import { validateReceipts } from './terminal-api'
import { TerminalError, validateEnrollment } from '../offline/validation'

const timestamp = '2026-12-28T10:05:00.000000Z'
const identity = { terminalId: 'A', branchId: 'amman', provisioningId: 'enrollment-a', datasetId: 'two-terminals' }
const scope = { businessEventId: 'event', allocationGeneration: 1 }
const batch: SyncBatch = {
  identity,
  events: ['one', 'two'].map((eventId, i) => ({
    ...scope, eventId, occurredAt: timestamp, sequence: i + 1, incidentId: null,
    payloadVersion: 1, outcome: 'waitlisted', rightId: null,
  })),
}
const valid: SyncResult = {
  batchId: 1, receivedAt: timestamp,
  receipts: [
    { eventId: 'one', status: 'duplicate', decidedAt: timestamp },
    { eventId: 'two', status: 'retryable', reason: 'sequence_gap', decidedAt: timestamp },
  ],
}

describe('Phase 04 receipt contract', () => {
  it('accepts a correlated mixed response and retains retryable items', () => {
    expect(validateReceipts(batch, valid)).toEqual(valid)
  })

  it('fails closed on incomplete, reordered or malformed receipts', () => {
    for (const changes of [
      { receipts: [] }, { receipts: [...valid.receipts].reverse() }, { batchId: 0 },
      { receivedAt: 'yesterday' }, { receipts: [valid.receipts[0], null] },
      { receipts: [{ ...valid.receipts[0], status: 'ok' }, valid.receipts[1]] },
      { receipts: [valid.receipts[0], { ...valid.receipts[1], reason: '' }] },
      { receipts: [{ ...valid.receipts[0], decidedAt: 'invalid' }, valid.receipts[1]] },
    ]) {
      const result = { ...valid, ...changes } as SyncResult
      expect(() => validateReceipts(batch, result)).toThrow(TerminalError)
    }
  })
})

it('validates owner, grant scope and exclusive rights offline before activation', () => {
  const grant = {
    ...scope, identity, issuedAt: timestamp, grantId: 'grant-A',
    rightIds: ['R01'], consumedRightIds: [],
  }
  const data = {
    ...scope, identity, provisionedAt: timestamp, bookingValueMinor: 12500,
    grants: [grant], credential: 'x'.repeat(43),
  }
  expect(() => validateEnrollment(data)).not.toThrow()
  for (const changed of [
    { ...grant, allocationGeneration: 2 }, { ...grant, identity: { ...identity, terminalId: 'B' } },
    { ...grant, rightIds: ['R01', 'R01'] }, { ...grant, consumedRightIds: ['R02'] },
  ]) {
    expect(() => validateEnrollment({ ...data, grants: [changed] })).toThrow(TerminalError)
  }
})

it('rejects missing terminal credentials', () => {
  const invalid = vi.fn(() => validateEnrollment({
    ...scope, identity, provisionedAt: timestamp, bookingValueMinor: 0, grants: [], credential: '',
  }))
  expect(invalid).toThrow(TerminalError)
})
