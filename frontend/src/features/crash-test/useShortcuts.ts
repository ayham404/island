import { useLayoutEffect, useRef } from 'react'
import type { Presentation } from '../../app/presentation'
import { presetKeys } from './draft'
import { crashTest } from './session'

export const shortcuts = [
  ['Space', 'Start, pause or resume'],
  ['→', 'Next step'],
  ['R', 'Replay'],
  ['S', 'Skip to results'],
  ['1 to 5', 'Choose a scenario'],
  ['F', 'Presentation mode'],
  ['Esc', 'Leave presentation mode'],
] as const

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.matches('input:not([type="radio"]):not([type="range"]), select, textarea')
}

/**
 * Presenter keys. Focused controls other than the main action keep their own behavior.
 * Layout effects attach the keys before the page is painted, so an early press is not lost.
 */
export function useShortcuts(presentation: Presentation): void {
  const latest = useRef(presentation)
  useLayoutEffect(() => { latest.current = presentation })

  useLayoutEffect(() => {
    function onKey(event: KeyboardEvent) {
      const { presenting, enter, exit } = latest.current
      if (event.key === 'Escape' && presenting) return exit()
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || isTyping(event.target)) return
      const target = event.target instanceof HTMLElement ? event.target : null
      const { playback, step } = crashTest.getState()
      const playing = playback?.getFrame().status
      if (event.key === ' ') {
        if (target?.closest('button:not([data-main-action]), a, summary, input')) return
        event.preventDefault()
        if (playing === 'playing' || playing === 'paused') crashTest.togglePlayback()
        else crashTest.advance()
        return
      }
      if (event.key === 'ArrowRight') {
        if (target?.matches('input')) return
        event.preventDefault()
        return crashTest.advance()
      }
      const key = event.key.toLowerCase()
      const preset = presetKeys[Number(key) - 1]
      if (preset) crashTest.selectPreset(preset)
      else if (key === 'r' && step !== 'configure') crashTest.replay()
      else if (key === 's') crashTest.skip()
      else if (key === 'f') (presenting ? exit : enter)()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
