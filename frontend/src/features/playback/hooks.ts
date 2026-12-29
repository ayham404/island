import { useCallback, useSyncExternalStore } from 'react'
import type { Playback } from './controller'
import type { BranchFrame, TotalsFrame } from './track'

const noSubscription = () => () => {}

/** Subscribe to one derived value. The component renders only when that value changes. */
export function usePlaybackValue<T>(playback: Playback | null, read: (playback: Playback) => T, fallback: T): T {
  return useSyncExternalStore(
    playback ? playback.subscribe : noSubscription,
    () => playback ? read(playback) : fallback,
  )
}

export function useBranchFrame(playback: Playback | null, id: string, fallback: BranchFrame): BranchFrame {
  const read = useCallback((source: Playback) => source.branch(id), [id])
  return usePlaybackValue(playback, read, fallback)
}

const readTotals = (playback: Playback) => playback.totals()
export function useTotals(playback: Playback | null): TotalsFrame | null {
  return usePlaybackValue<TotalsFrame | null>(playback, readTotals, null)
}

const readStatus = (playback: Playback) => playback.getFrame().status
export function usePlaybackStatus(playback: Playback | null) {
  return usePlaybackValue(playback, readStatus, 'idle')
}
