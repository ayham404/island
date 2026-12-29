import { expect, it } from 'vitest'
import type { OperationalEvent } from '../types/offline'
import { buildBlackBox } from './blackBox'

it('replays device sequence, keeps the server timestamp distinct and quarantines rejected rights', () => {
  const at = '2026-12-29T08:01:00Z'
  const receivedAt = '2026-12-29T09:00:00Z'
  const events: OperationalEvent[] = [
    { type: 'RESOURCES_ALLOCATED', at, sequence: 1, rightIds: ['one', 'two'] },
    { type: 'OFFLINE_BOOKING_CONFIRMED', at, sequence: 2, operationId: 'x', rightId: 'one' },
    { type: 'REQUEST_WAITLISTED', at, sequence: 3, operationId: 'y', rightId: 'remote' },
    { type: 'DUPLICATE_RECONCILED', at, sequence: 4, operationId: 'x', receivedAt,
      receipt: { status: 'duplicate', decidedAt: receivedAt, eventId: 'x' } },
    { type: 'BOOKING_CONFIRMED', at, sequence: 5, operationId: 'z', rightId: 'two' },
    { type: 'OPERATION_REJECTED', at, sequence: 6, operationId: 'z', receivedAt,
      receipt: { status: 'rejected', decidedAt: receivedAt, eventId: 'z', reason: 'invalid_generation' } },
  ]
  const box = buildBlackBox({ terminalId: 'A', provisioningId: 'p', initialRights: 2, bookingValueMinor: 12500, events })
  expect(box.summary).toEqual({ confirmed: 1, waitlisted: 1, unused: 0, stranded: 0, duplicatesPrevented: 1, estimatedValueMinor: 12500 })
  expect(box.events[3]).toMatchObject({ id: 'p:4', terminalId: 'A', at, receivedAt })
  expect(box.replay().step(3).current).toMatchObject({ unused: 1, confirmed: 1, waitlisted: 1, stranded: 0 })
  expect(box.step(-1).current.confirmed).toBe(2)
  expect(box.replay().step(100).current).toEqual(box.summary)
})
