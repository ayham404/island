import type { SyncProgress } from '../../types/offline'

export interface SyncSummary extends Pick<SyncProgress, 'accepted' | 'duplicate' | 'rejected' | 'pending'> {
  /** Share of operations with a final receipt. Null when there was nothing to send. */
  readonly progress: number | null
}

/** Reads the outbox counts. A retryable operation has no final receipt, so it is part of `pending`. */
export function summarizeSync({ accepted, duplicate, rejected, pending }: SyncProgress): SyncSummary {
  const settled = accepted + duplicate + rejected
  const total = settled + pending
  return { accepted, duplicate, rejected, pending, progress: total === 0 ? null : settled / total }
}
