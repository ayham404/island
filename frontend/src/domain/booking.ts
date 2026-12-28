import type {
  BookingOperation, BookingRequest, BookingState, BookingTransition, ResourceRight,
} from '../types/domain'
import { isAvailable, verifyConservation } from './rights'
import { DomainError, validateCount, validateId } from './validation'

function validateRequest(request: BookingRequest): void {
  validateId(request.eventId, 'Operation ID')
  validateId(request.resourceId, 'Resource ID')
  validateId(request.ownerId, 'Owner ID')
  if (typeof request.requestedAt === 'number') {
    validateCount(request.requestedAt, 'Request minute')
  } else {
    validateId(request.requestedAt, 'Request timestamp')
  }
}

export function consumeRight(right: ResourceRight, request: BookingRequest): ResourceRight {
  validateRequest(request)
  if (right.resourceId !== request.resourceId || right.ownerId !== request.ownerId) {
    throw new DomainError('ownership', 'This right is outside the requested allocation.')
  }
  if (right.state === 'consumed') throw new DomainError('right-consumed', 'This right is already spent.')
  if (right.state !== 'allocated') throw new DomainError('ownership', 'This right is unallocated.')
  return { ...right, state: 'consumed', consumedBy: request.eventId }
}

/** Resolve one request using the owner's first available right and the operation ID lookup. */
export function decideBooking(
  request: BookingRequest,
  nextRight: ResourceRight | undefined,
  previous?: BookingOperation,
): { operation: BookingOperation; spent: ResourceRight | null; duplicate: boolean } {
  validateRequest(request)
  if (previous) {
    if (previous.eventId !== request.eventId || previous.resourceId !== request.resourceId ||
        previous.ownerId !== request.ownerId || previous.requestedAt !== request.requestedAt) {
      throw new DomainError('operation-conflict', 'Operation ID was already used for a different request.')
    }
    return { operation: previous, spent: null, duplicate: true }
  }
  if (!nextRight) {
    const operation: BookingOperation = { ...request, outcome: 'waitlisted', rightId: null }
    return { operation, spent: null, duplicate: false }
  }
  const spent = consumeRight(nextRight, request)
  const operation: BookingOperation = { ...request, outcome: 'confirmed', rightId: spent.rightId }
  return { operation, spent, duplicate: false }
}

/** Immutable transition for a complete pool, including the operation history. */
export function processBooking(state: BookingState, request: BookingRequest): BookingTransition {
  verifyConservation(state.resource, state.rights)
  const previous = state.operations.get(request.eventId)
  let nextRight: ResourceRight | undefined
  for (const right of state.rights) {
    if (right.consumedBy === request.eventId && !previous) {
      throw new DomainError('operation-conflict', 'The spent right has no corresponding operation record.')
    }
    if (isAvailable(right, request.ownerId) && (!nextRight || right.rightId < nextRight.rightId)) {
      nextRight = right
    }
  }
  const { operation, spent, duplicate } = decideBooking(request, nextRight, previous)
  if (request.resourceId !== state.resource.resourceId) {
    throw new DomainError('ownership', 'The request belongs to a different resource.')
  }
  if (duplicate) return { state, operation, duplicate }

  const rights = spent ? state.rights.map(right => right === nextRight ? spent : right) : state.rights
  const operations = new Map(state.operations).set(request.eventId, operation)
  return { state: { ...state, rights, operations }, operation, duplicate }
}
