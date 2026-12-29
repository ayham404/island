import { createContext, useContext, useLayoutEffect } from 'react'
import type { Desk } from '../last-seat/types'
import type { SceneId } from './scenes'

export interface ActProps {
  readonly scene: SceneId
  /** Changes when the presenter restarts the scene. */
  readonly run: number
  readonly owner: Desk
  readonly localLink: boolean
}

/** The current act registers what the P key should do. */
export const ToggleContext = createContext<{ current: (() => void) | null }>({ current: null })

export function useDeckToggle(toggle: () => void): void {
  const target = useContext(ToggleContext)
  useLayoutEffect(() => {
    target.current = toggle
    return () => { target.current = null }
  }, [target, toggle])
}
