import type { SyncResult } from '../../types/domain'

export interface SyncSummary {
  readonly accepted: number
  readonly duplicate: number
  readonly rejected: number
  readonly pending: number
  /** Share of operations with a server receipt. Null when there was nothing to send. */
  readonly progress: number | null
}

/** Counts actual receipts. Operations without one stay pending. */
export function summarizeSync(results: readonly SyncResult[], sent: number): SyncSummary {
  const latest = new Map(results.flatMap(result => result.receipts).map(receipt => [receipt.eventId, receipt.status]))
  const count = (status: string) => [...latest.values()].filter(value => value === status).length
  return {
    accepted: count('accepted'), duplicate: count('duplicate'), rejected: count('rejected'),
    pending: Math.max(0, sent - latest.size), progress: sent === 0 ? null : Math.min(1, latest.size / sent),
  }
}
