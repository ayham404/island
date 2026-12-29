import { estimateSurvival, generateSyntheticRights, processBooking, remainingCapacity, type BookingOperation, type BookingState, type SurvivalEstimate } from '../../domain'
import { scenarioPresets, type SimulationInput } from '../../simulation'

const input: SimulationInput = scenarioPresets.unexpectedRush.input
export const previewBranches = input.branches ?? []
const resource = { resourceId: 'sample-event', capacity: input.capacity }

export interface PreviewEntry {
  readonly operation: BookingOperation
  readonly time: Date
  /** Recorded while the preview link was off. Nothing in this phase can deliver it. */
  readonly offline: boolean
}

export interface TerminalPreview {
  readonly branchId: string
  readonly connected: boolean
  readonly booking: BookingState
  readonly entries: readonly PreviewEntry[]
}

/** A disposable pool. It lives in component state and never reaches storage or the network. */
export function createPreview(branchId = previewBranches[0]!.id): TerminalPreview {
  return {
    branchId, connected: true, entries: [],
    booking: { resource, rights: generateSyntheticRights(resource, input.currentAllocation), operations: new Map() },
  }
}

export function assignedRights(preview: TerminalPreview): number {
  return input.currentAllocation[preview.branchId]!
}

export function rightsLeft({ booking, branchId }: TerminalPreview): number {
  return remainingCapacity(booking.rights, branchId)
}

export function pendingCount({ entries }: TerminalPreview): number {
  return entries.filter(entry => entry.offline).length
}

/** Each request goes through the same decision rule as the Crash Test engine. */
export function book(preview: TerminalPreview, time: Date, count = 1): TerminalPreview {
  let { booking } = preview
  const added: PreviewEntry[] = []
  for (let i = 0; i < count; i++) {
    const { state, operation } = processBooking(booking, {
      eventId: `preview-${booking.operations.size + 1}`, resourceId: resource.resourceId,
      ownerId: preview.branchId, requestedAt: time.toISOString(),
    })
    booking = state
    added.unshift({ operation, time, offline: !preview.connected })
  }
  return { ...preview, booking, entries: [...added, ...preview.entries] }
}

const minimumWindowMs = 10_000

/** Null until there is a long enough window to measure a rate. */
export function survival(preview: TerminalPreview, now: number): SurvivalEstimate | null {
  const remainingRights = rightsLeft(preview)
  const first = preview.entries.at(-1)
  const elapsed = first ? now - first.time.getTime() : 0
  if (remainingRights > 0 && elapsed < minimumWindowMs) return null
  return estimateSurvival({
    remainingRights, observedRequests: preview.entries.length,
    observationMinutes: Math.max(elapsed, minimumWindowMs) / 60_000, minimumSamples: 3,
  })
}

export function formatDuration(minutes: number): string {
  if (minutes >= 90) return `${(minutes / 60).toFixed(1)} h`
  const seconds = Math.floor(minutes * 60)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
