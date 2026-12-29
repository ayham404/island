import { createPreviewDriver } from './preview'
import type { LastSeatDriver } from './types'

/**
 * Integration point for Codex. Return a live `LastSeatDriver` here once the terminal
 * controller is merged. The page and the stage read only the interface.
 */
export function createLastSeatDriver(): LastSeatDriver {
  return createPreviewDriver()
}
