import { createPreviewDriver } from './preview'
import type { LastSeatDriver } from './types'

// This preview uses disposable state. Real desks use separate enrolled profiles on /terminal.
export function createLastSeatDriver(): LastSeatDriver {
  return createPreviewDriver()
}
