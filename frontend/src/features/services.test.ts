import { describe, expect, it } from 'vitest'
import { resolveRoute } from '../app/router'
import type { CommandCenter } from '../types/domain'
import { simulate, scenarioPresets } from '../simulation'
import { describeRisk, framesFromSnapshot } from './command-center/network'
import { summarizeSync } from './recovery/sync'
import { assignedRights, book, createPreview, pendingCount, rightsLeft, survival } from './terminal/preview'

const at = new Date('2026-12-29T10:00:00Z')

describe('live command center adapter', () => {
  const snapshot: CommandCenter = {
    datasetId: 'two-terminals', asOf: '2026-12-29T10:00:00Z', capacity: 10, available: 0, activity: [], incidents: [],
    terminals: [
      { terminalId: 'A', branchId: 'amman', lastSeenAt: '2026-12-29T09:00:00Z', freshness: 'stale', allocated: 4, confirmed: 2, waitlisted: 0, pending: null },
      { terminalId: 'B', branchId: 'irbid', lastSeenAt: '2026-12-29T10:00:00Z', freshness: 'current', allocated: 1, confirmed: 3, waitlisted: 1, pending: 2 },
      { terminalId: 'C', branchId: 'aqaba', lastSeenAt: null, freshness: 'unknown', allocated: 0, confirmed: 0, waitlisted: 0, pending: null },
    ],
  }

  it('maps contract fields to stage frames', () => {
    expect(framesFromSnapshot(snapshot)).toEqual({
      A: { link: 'isolated', status: 'stale', allocation: 6, remaining: 4, confirmed: 2, waitlisted: 0 },
      B: { link: 'synchronizing', status: 'synchronizing', allocation: 4, remaining: 1, confirmed: 3, waitlisted: 1 },
      C: { link: 'unknown', status: 'unknown', allocation: 0, remaining: 0, confirmed: 0, waitlisted: 0 },
    })
  })

  it('describes the first branch to run out', () => {
    const { input } = scenarioPresets.unexpectedRush
    expect(describeRisk(input, simulate(input, input.currentAllocation)).headline).toBe('If the connection dropped now, Amman would sell out in 33 minutes.')
    const quiet = scenarioPresets.quietPeriod.input
    expect(describeRisk(quiet, simulate(quiet, quiet.currentAllocation)).headline).toContain('cover the whole outage')
  })
})

describe('synchronization summary', () => {
  it('counts each operation once and leaves the rest pending', () => {
    const summary = summarizeSync([
      { receivedAt: '', receipts: [{ eventId: '1', status: 'accepted' }, { eventId: '2', status: 'rejected', reason: 'right_not_owned' }] },
      { receivedAt: '', receipts: [{ eventId: '1', status: 'duplicate' }] },
    ], 4)
    expect(summary).toEqual({ accepted: 0, duplicate: 1, rejected: 1, pending: 2, progress: 0.5 })
    expect(summarizeSync([], 0).progress).toBeNull()
  })
})

describe('terminal preview', () => {
  it('uses the domain rule until rights run out, then waitlists', () => {
    const start = createPreview('amman')
    const used = book(start, at, 36)
    expect(assignedRights(used)).toBe(34)
    expect(rightsLeft(used)).toBe(0)
    expect(used.entries.filter(entry => entry.operation.outcome === 'waitlisted')).toHaveLength(2)
    expect(rightsLeft(start)).toBe(34)
  })

  it('counts only operations recorded while disconnected as pending', () => {
    const offline = { ...book(createPreview(), at, 2), connected: false }
    const pending = book(offline, at, 3)
    expect(pendingCount(pending)).toBe(3)
    expect(pendingCount({ ...pending, connected: true })).toBe(3)
  })

  it('waits for enough history before estimating survival', () => {
    const now = at.getTime()
    expect(survival(createPreview(), now)).toBeNull()
    expect(survival(book(createPreview(), at, 4), now + 5000)).toBeNull()
    expect(survival(book(createPreview(), at, 2), now + 60_000)).toMatchObject({ available: false, reason: 'insufficient-history' })
    expect(survival(book(createPreview(), at, 4), now + 60_000)).toMatchObject({ available: true, requestsPerMinute: 4, minutes: 7.5 })
    expect(survival(book(createPreview(), at, 34), now)).toMatchObject({ available: true, minutes: 0 })
  })
})

describe('routes', () => {
  it('opens the Command Center at the root and rejects unknown paths', () => {
    expect(['/', '/dashboard/', '/crash-test', '/nope'].map(resolveRoute)).toEqual(['/dashboard', '/dashboard', '/crash-test', null])
  })
})
