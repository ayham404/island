import type { BusinessResource, ResourceRight } from '../types/domain'
import type { Allocation } from '../types/simulation'
import { DomainError, validateCount, validateId, validateOwners } from './validation'

export function validateCapacity(capacity: number): void {
  validateCount(capacity, 'Capacity')
}

/** Return the unallocated central reserve after validating the entire plan. */
export function validateAllocationPlan(
  capacity: number,
  allocation: Allocation,
  owners = Object.keys(allocation),
): number {
  validateCapacity(capacity)
  validateOwners(owners)
  if (Object.keys(allocation).length !== owners.length || owners.some(id => !Object.hasOwn(allocation, id))) {
    throw new DomainError('invalid-allocation', 'Allocation must cover exactly the registered owners.')
  }
  let reserve = capacity
  for (const id of owners) {
    const count = allocation[id]!
    validateCount(count, `Allocation for ${id}`)
    reserve -= count
    if (reserve < 0) throw new DomainError('invalid-allocation', 'Allocation exceeds capacity.')
  }
  return reserve
}

export function generateSyntheticRights(
  resource: BusinessResource,
  allocation: Allocation,
  generation = 1,
): readonly ResourceRight[] {
  const { capacity, resourceId } = resource
  validateId(resourceId, 'Resource ID')
  validateAllocationPlan(capacity, allocation)
  validateCount(generation, 'Generation')
  if (generation === 0) throw new DomainError('invalid-input', 'Allocation generation starts at one.')
  if (capacity > 100_000) {
    throw new DomainError('simulation-limit', 'A synthetic pool supports at most 100,000 rights.')
  }

  const rights: ResourceRight[] = []
  const nextId = () => String(rights.length + 1).padStart(String(capacity).length, '0')
  for (const ownerId of Object.keys(allocation).sort()) {
    for (let i = 0; i < allocation[ownerId]!; i++) {
      rights.push({ resourceId, rightId: nextId(), ownerId, generation, state: 'allocated', consumedBy: null })
    }
  }
  while (rights.length < capacity) {
    rights.push({ resourceId, rightId: nextId(), ownerId: null, generation: 0, state: 'available', consumedBy: null })
  }
  return rights
}

export function verifyConservation(resource: BusinessResource, rights: readonly ResourceRight[]) {
  validateCapacity(resource.capacity)
  validateId(resource.resourceId, 'Resource ID')
  const ids = new Set<string>()
  const consumed = new Set<string>()
  let available = 0
  let allocated = 0
  for (const right of rights) {
    validateId(right.rightId, 'Right ID')
    if (right.resourceId !== resource.resourceId || ids.has(right.rightId)) {
      throw new DomainError('conservation', 'Each right must belong to this resource and occur exactly once.')
    }
    ids.add(right.rightId)
    if (right.state === 'available') {
      if (right.ownerId !== null || right.generation !== 0 || right.consumedBy !== null) {
        throw new DomainError('conservation', 'A central right cannot have an owner or consumption.')
      }
      available++
      continue
    }
    validateId(right.ownerId, 'Right owner')
    validateCount(right.generation, 'Generation')
    if (right.generation === 0) throw new DomainError('conservation', 'An assigned right needs a generation.')
    if (right.state === 'allocated' && right.consumedBy === null) {
      allocated++
    } else if (right.state === 'consumed' && !consumed.has(right.consumedBy)) {
      validateId(right.consumedBy, 'Consumption ID')
      consumed.add(right.consumedBy)
    } else {
      throw new DomainError('conservation', 'Invalid right state or repeated consumption ID.')
    }
  }
  if (available + allocated + consumed.size !== resource.capacity) {
    throw new DomainError('conservation', 'Resource counts do not match capacity.')
  }
  return { available, allocated, consumed: consumed.size }
}

export function isAvailable(right: ResourceRight, ownerId: string): boolean {
  return right.state === 'allocated' && right.ownerId === ownerId
}

export function remainingCapacity(rights: readonly ResourceRight[], ownerId: string): number {
  return rights.filter(right => isAvailable(right, ownerId)).length
}
