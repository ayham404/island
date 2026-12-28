import { describe, expect, it } from 'vitest'
import {
  consumeRight, DomainError, generateSyntheticRights, isAvailable, processBooking,
  remainingCapacity, validateAllocationPlan, validateCapacity, verifyConservation,
} from './index'
import type { BookingRequest, BookingState, ResourceRight } from './index'

const resource = { resourceId: 'tour', capacity: 4 }
const request: BookingRequest = { resourceId: 'tour', ownerId: 'A', eventId: 'op-1', requestedAt: 2 }

function initial(): BookingState {
  return { resource, rights: generateSyntheticRights(resource, { B: 1, A: 2 }, 3), operations: new Map() }
}

describe('resource accounting', () => {
  it('assigns unique stable IDs and leaves central capacity unavailable to owners', () => {
    const { rights } = initial()
    expect(rights.map(right => right.ownerId)).toEqual(['A', 'A', 'B', null])
    expect(rights[0]).toMatchObject({ generation: 3, state: 'allocated', rightId: '1' })
    expect(isAvailable(rights[0]!, 'B')).toBe(false)
    expect(isAvailable(rights[3]!, 'A')).toBe(false)
    expect(remainingCapacity(rights, 'A')).toBe(2)
    expect(verifyConservation(resource, rights)).toEqual({ available: 1, allocated: 3, consumed: 0 })
    expect(validateAllocationPlan(4, { A: 2, B: 1 })).toBe(1)
  })

  it.each([-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects invalid capacity %s', capacity => {
    expect(() => validateCapacity(capacity)).toThrow(DomainError)
  })

  it('rejects invalid plans and generations', () => {
    for (const plan of [{ A: 4, B: 1 }, { A: -1, B: 2 }, { A: 1.2, B: 1 }, { A: 1 }, { A: 2, C: 1 }]) {
      expect(() => validateAllocationPlan(4, plan, ['A', 'B'])).toThrow(DomainError)
    }
    expect(() => generateSyntheticRights(resource, { A: 1 }, 0)).toThrow(DomainError)
    expect(() => generateSyntheticRights(resource, { A: 1, ' ': 2 })).toThrow(DomainError)
  })

  it('rejects duplicate rights, missing rights, foreign rights and repeated consumption IDs', () => {
    const { rights } = initial()
    const spent = consumeRight(rights[0]!, request)
    const invalid: ResourceRight[][] = [
      [rights[0]!, ...rights.slice(0, 3)],
      rights.slice(1),
      [{ ...rights[0]!, resourceId: 'other' }, ...rights.slice(1)],
      [spent, consumeRight(rights[1]!, request), ...rights.slice(2)],
    ]
    for (const pool of invalid) {
      expect(() => verifyConservation(resource, pool)).toThrow(expect.objectContaining({ code: 'conservation' }))
    }
  })
})

describe('booking transitions', () => {
  it('uses the first available ID and preserves the original state', () => {
    const state = initial()
    const first = processBooking({ ...state, rights: [...state.rights].reverse() }, request)
    expect(first.operation).toMatchObject({ outcome: 'confirmed', rightId: '1' })
    expect(first.duplicate).toBe(false)
    expect(first.state.rights.find(right => right.rightId === '1')).toMatchObject({
      state: 'consumed', consumedBy: 'op-1', generation: 3, ownerId: 'A',
    })
    expect(state.operations.size).toBe(0)
    expect(remainingCapacity(state.rights, 'A')).toBe(2)
    expect(remainingCapacity(first.state.rights, 'A')).toBe(1)
  })

  it('waitlists after exhaustion and keeps another terminal’s rights and the reserve intact', () => {
    const first = processBooking(initial(), request)
    const second = processBooking(first.state, { ...request, eventId: 'op-2' })
    const waiting = processBooking(second.state, { ...request, eventId: 'op-3' })
    expect(second.operation.rightId).toBe('2')
    expect(waiting.operation).toMatchObject({ outcome: 'waitlisted', rightId: null })
    expect(waiting.state.rights).toBe(second.state.rights)
    expect(remainingCapacity(waiting.state.rights, 'B')).toBe(1)
    expect(verifyConservation(resource, waiting.state.rights)).toEqual({ available: 1, allocated: 1, consumed: 2 })
    expect(waiting.state.operations.size).toBe(3)
  })

  it('replays confirmations and waitlists without any new effect', () => {
    const confirmed = processBooking(initial(), request)
    const wait = { ...request, ownerId: 'C', eventId: 'wait' }
    const waiting = processBooking(confirmed.state, wait)
    for (const original of [confirmed, waiting]) {
      const retry = processBooking(waiting.state, original.operation)
      expect(retry.duplicate).toBe(true)
      expect(retry.state).toBe(waiting.state)
      expect(retry.operation).toBe(original.operation)
    }
  })

  it('detects operation ID collisions across owners, timestamps and resources', () => {
    const { state } = processBooking(initial(), request)
    for (const changes of [{ ownerId: 'B' }, { requestedAt: 3 }, { resourceId: 'different' }]) {
      expect(() => processBooking(state, { ...request, ...changes }))
        .toThrow(expect.objectContaining({ code: 'operation-conflict' }))
    }
  })

  it('refuses to spend a second right if a prior consumption has lost its operation record', () => {
    const { state } = processBooking(initial(), request)
    expect(() => processBooking({ ...state, operations: new Map() }, request))
      .toThrow(expect.objectContaining({ code: 'operation-conflict' }))
  })

  it('rejects consumption of foreign, central and spent rights', () => {
    const { rights } = initial()
    for (const right of [rights[2]!, rights[3]!, { ...rights[0]!, resourceId: 'other' }]) {
      expect(() => consumeRight(right, request)).toThrow(expect.objectContaining({ code: 'ownership' }))
    }
    const spent = consumeRight(rights[0]!, request)
    expect(() => consumeRight(spent, { ...request, eventId: 'another' }))
      .toThrow(expect.objectContaining({ code: 'right-consumed' }))
  })
})
