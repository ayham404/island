import type { PlanResult, SimulationInput } from '../../simulation'
import { Playback } from '../playback/controller'
import { compileTrack } from '../playback/track'
import { branchNames } from '../crash-test/narrate'
import { reconcile, type Reconciliation } from './reconcile'

export type ChapterKind = 'link' | 'low' | 'out' | 'restored' | 'synced' | 'final'

export interface Chapter {
  readonly id: string
  /** Position on the whole recording, from 0 to 1. */
  readonly share: number
  readonly kind: ChapterKind
  /** Null after the outage, where the recording no longer counts minutes. */
  readonly minute: number | null
  readonly title: string
}

export interface Recording {
  readonly input: SimulationInput
  readonly plan: PlanResult
  readonly playback: Playback
  readonly recovery: Reconciliation
  readonly chapters: readonly Chapter[]
  readonly restoredAt: number
}

/** One incident from the last connected moment to the final reconciliation. */
export function record(input: SimulationInput, plan: PlanResult): Recording {
  const names = branchNames(input)
  const nameOf = (id: string) => names.get(id) ?? id
  const recovery = reconcile(plan)
  const track = compileTrack(plan, input.durationMinutes)
  const playback = new Playback(track, { recovery })
  const chapters: Chapter[] = [{ id: 'start', share: 0, kind: 'link', minute: 0, title: 'All branches connected' }]
  let restoredAt = 1
  for (const milestone of track.milestones) {
    const { sequence, minute, type, branchId } = milestone
    const at = { id: `event-${sequence}`, share: playback.shareOfEvent(milestone), minute }
    if (type === 'OUTAGE_STARTED') chapters.push({ ...at, kind: 'link', title: 'Connection lost' })
    if (type === 'RESOURCE_WARNING') chapters.push({ ...at, kind: 'low', title: `${nameOf(branchId!)} running low` })
    if (type === 'ALLOCATION_EXHAUSTED') chapters.push({ ...at, kind: 'out', title: `${nameOf(branchId!)} ran out` })
    if (type === 'OUTAGE_ENDED') {
      restoredAt = at.share
      chapters.push({ ...at, kind: 'restored', title: 'Connection restored' })
    }
  }
  for (const [id, delivery] of Object.entries(recovery.completeAt).sort((a, b) => a[1] - b[1])) {
    if (delivery > 0) chapters.push({ id: `synced-${id}`, share: playback.shareOfDelivery(delivery), kind: 'synced', minute: null, title: `${nameOf(id)} synchronized` })
  }
  chapters.push({ id: 'final', share: 1, kind: 'final', minute: null, title: 'Everything reconciled' })
  return { input, plan, playback, recovery, restoredAt, chapters: chapters.sort((a, b) => a.share - b.share) }
}

const tolerance = 1e-6

export function chapterAt(chapters: readonly Chapter[], share: number): number {
  return Math.max(0, chapters.findLastIndex(chapter => chapter.share <= share + tolerance))
}

/** The next chapter in one direction. Stepping back from between two chapters returns to the earlier one. */
export function stepChapter(chapters: readonly Chapter[], share: number, delta: 1 | -1): Chapter {
  const target = delta === 1
    ? chapters.find(chapter => chapter.share > share + tolerance)
    : chapters.findLast(chapter => chapter.share < share - tolerance)
  return target ?? (delta === 1 ? chapters.at(-1)! : chapters[0]!)
}
