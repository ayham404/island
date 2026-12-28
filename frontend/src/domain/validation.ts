export type DomainErrorCode =
  | 'invalid-input'
  | 'invalid-allocation'
  | 'ownership'
  | 'right-consumed'
  | 'operation-conflict'
  | 'conservation'
  | 'simulation-limit'

export class DomainError extends Error {
  constructor(readonly code: DomainErrorCode, message: string) {
    super(message)
    this.name = 'DomainError'
  }
}

export function validateCount(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError('invalid-input', `${field} must be a nonnegative safe integer.`)
  }
}

export function validateId(id: string, field: string): void {
  if (typeof id !== 'string' || !id.trim()) {
    throw new DomainError('invalid-input', `${field} must be a nonempty string.`)
  }
}

export function validateOwners(ids: readonly string[]): void {
  if (ids.length === 0 || new Set(ids).size !== ids.length) {
    throw new DomainError('invalid-input', 'Provide at least one owner and use unique IDs.')
  }
  for (const id of ids) validateId(id, 'Owner ID')
}
