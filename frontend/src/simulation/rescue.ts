import {
  consumeRight, DomainError, generateSyntheticRights, isAvailable, validateAllocationPlan, verifyConservation,
} from '../domain'
import { validateCount, validateId } from '../domain/validation'
import type { RescueState, Transfer } from '../types/experience'
import type { Allocation } from '../types/simulation'

type TransferRequest = Pick<Transfer, 'id' | 'from' | 'to' | 'count'>
const resourceId = 'smart-rescue'

function initialize(capacity: number, allocation: Allocation, waiting: Allocation, localLink: boolean): RescueState {
  const total = Object.values(waiting).reduce((sum, count) => sum + count, 0)
  validateAllocationPlan(total, waiting, Object.keys(allocation))
  return {
    mode: 'simulation', localLink, waiting: { ...waiting }, transfers: [],
    rights: generateSyntheticRights({ resourceId, capacity }, allocation),
  }
}

function checkLink(state: RescueState) {
  if (state.localLink !== true) throw new DomainError('invalid-input', 'A local communication path is required.')
}

function transfer(state: RescueState, request: TransferRequest, interrupt = false): RescueState {
  const { id, from, to, count } = request
  validateId(id, 'Transfer ID')
  validateCount(count, 'Transfer size')
  if (!count || from === to || !Object.hasOwn(state.waiting, from) || !Object.hasOwn(state.waiting, to)) {
    throw new DomainError('invalid-input', 'Choose two distinct terminals and a positive quantity.')
  }
  const prior = state.transfers.find(item => item.id === id)
  if (prior && (prior.from !== from || prior.to !== to || prior.count !== count)) {
    throw new DomainError('operation-conflict', 'Transfer ID already used for a different request.')
  }
  if (prior?.status === 'completed') return state
  checkLink(state)
  // Interrupted transfers reserve the exact rights. Neither participant can use them until reconciliation.
  const reserved = new Set(state.transfers.filter(item => item.status === 'interrupted').flatMap(item => item.rightIds))
  const rightIds = prior?.rightIds ?? state.rights.filter(right =>
    isAvailable(right, from) && !reserved.has(right.rightId)).slice(0, count).map(right => right.rightId)
  const selected = new Set(rightIds)
  const eligible = state.rights.filter(right => selected.has(right.rightId) && isAvailable(right, from))
  if (eligible.length !== count) throw new DomainError('ownership', 'The sender lacks eligible unused rights.')
  const entry: Transfer = { id, from, to, count, rightIds, status: interrupt ? 'interrupted' : 'completed' }
  const transfers = prior ? state.transfers.map(item => item.id === id ? entry : item) : [...state.transfers, entry]
  const rights = interrupt ? state.rights : state.rights.map(right => right.state === 'allocated' && selected.has(right.rightId)
    ? { ...right, ownerId: to, generation: right.generation + 1 } : right)
  verifyConservation({ resourceId, capacity: state.rights.length }, rights)
  return { ...state, transfers, rights }
}

function reconcile(state: RescueState, id: string): RescueState {
  const entry = state.transfers.find(item => item.id === id)
  if (!entry) throw new DomainError('invalid-input', 'Unknown transfer.')
  return transfer(state, entry)
}

function confirmWaiting(state: RescueState, terminal: string, limit = state.waiting[terminal]!): RescueState {
  if (!Object.hasOwn(state.waiting, terminal)) throw new DomainError('invalid-input', 'Unknown terminal.')
  validateCount(limit, 'Confirmation limit')
  const held = new Set(state.transfers.filter(item => item.status === 'interrupted').flatMap(item => item.rightIds))
  let waiting = state.waiting[terminal]!
  const rights = state.rights.map(right => {
    if (!waiting || !limit || !isAvailable(right, terminal) || held.has(right.rightId)) return right
    limit--
    waiting--
    return consumeRight(right, { resourceId, ownerId: terminal, eventId: 'rescue-' + right.rightId, requestedAt: 0 })
  })
  verifyConservation({ resourceId, capacity: state.rights.length }, rights)
  return { ...state, rights, waiting: { ...state.waiting, [terminal]: waiting } }
}

export const rescueService = {
  initialize, transfer, reconcile, confirmWaiting,
  setLocalLink: (state: RescueState, localLink: boolean): RescueState => ({ ...state, localLink }),
}
