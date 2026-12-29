import { createContext, useContext, useEffect, useMemo, useState } from 'react'

export interface Presentation {
  readonly presenting: boolean
  enter(): void
  exit(): void
}

export const PresentationContext = createContext<Presentation>({ presenting: false, enter() {}, exit() {} })
export const usePresentation = () => useContext(PresentationContext)

/**
 * Presentation mode is a layout first. Browser fullscreen is requested on top of it,
 * so the mode still works where fullscreen is denied.
 */
export function usePresentationState(): Presentation {
  const [presenting, setPresenting] = useState(false)

  useEffect(() => {
    if (!presenting) return
    const onFullscreen = () => { if (!document.fullscreenElement) setPresenting(false) }
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [presenting])

  return useMemo(() => ({
    presenting,
    enter() {
      setPresenting(true)
      void document.documentElement.requestFullscreen?.().catch(() => {})
    },
    exit() {
      setPresenting(false)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    },
  }), [presenting])
}
