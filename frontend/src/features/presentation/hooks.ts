import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { Sequence } from './sequence'

/** Plays a list of moments. New `holds` or a new `run` start again from the first one. */
export function useSequence(holds: readonly number[], autoplay: boolean, run = 0) {
  // `run` is not read, it only asks for a fresh sequence.
  const sequence = useMemo(() => ({ run, value: new Sequence(holds) }), [holds, run]).value
  const frame = useSyncExternalStore(sequence.subscribe, sequence.getFrame)
  useEffect(() => {
    if (autoplay) sequence.play()
    return () => sequence.pause()
  }, [sequence, autoplay])
  return { sequence, ...frame }
}
