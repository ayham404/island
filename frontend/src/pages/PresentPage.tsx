import { useCallback, useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import { navigate } from '../app/router'
import type { Desk } from '../features/last-seat/types'
import { BlackBoxAct, CloseAct, CrashTestAct, LastSeatAct, RescueAct, StrategiesAct } from '../features/presentation/acts'
import { ToggleContext, type ActProps } from '../features/presentation/deck-context'
import { actionFor, deckKeys, sceneFromHash, scenes, type DeckAction, type Scene } from '../features/presentation/scenes'

const acts: Readonly<Record<Scene['act'], ComponentType<ActProps>>> = {
  'last-seat': LastSeatAct, rescue: RescueAct, 'crash-test': CrashTestAct,
  strategies: StrategiesAct, 'black-box': BlackBoxAct, close: CloseAct,
}

interface DeckState {
  readonly index: number
  readonly run: number
  readonly owner: Desk
  readonly localLink: boolean
}

const opening: DeckState = { index: 0, run: 0, owner: 'A', localLink: true }

function advance(state: DeckState, action: DeckAction): DeckState {
  const { index, run, owner, localLink } = state
  switch (action) {
    case 'next': return index === scenes.length - 1 ? state : { ...state, index: index + 1 }
    case 'previous': return index === 0 ? state : { ...state, index: index - 1 }
    // Home also undoes the owner and link choices, so every talk starts the same way.
    case 'first': return { ...opening, run: run + 1 }
    case 'restart': return { ...state, run: run + 1 }
    // Ownership only changes while both desks are connected, so go back to that moment.
    case 'owner': return scenes[index]!.act === 'last-seat' ? { ...state, index: 0, run: run + 1, owner: owner === 'A' ? 'B' : 'A' } : state
    case 'link': return scenes[index]!.act === 'rescue' ? { ...state, run: run + 1, localLink: !localLink } : state
    default: return state
  }
}

export default function PresentPage() {
  const [state, setState] = useState<DeckState>(() => ({ ...opening, index: sceneFromHash(window.location.hash) }))
  const toggle = useRef<(() => void) | null>(null)
  const scene = scenes[state.index]!
  const Act = acts[scene.act]

  const perform = useCallback((action: DeckAction) => {
    if (action === 'toggle') toggle.current?.()
    else if (action === 'fullscreen') {
      void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {})
    } else if (action === 'exit') {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      navigate('/dashboard')
    } else setState(current => advance(current, action))
  }, [])

  // Attached before paint, so a key pressed as the page appears still counts.
  useLayoutEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const action = actionFor(event.key)
      if (!action) return
      // An open help panel closes first.
      if (action === 'exit' && document.querySelector('#deck-keys:popover-open')) return
      event.preventDefault()
      // Holding a key must not race through the talk.
      if (!event.repeat) perform(action)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [perform])

  useLayoutEffect(() => {
    window.history.replaceState(null, '', `/present#${state.index + 1}`)
  }, [state.index])

  return (
    <ToggleContext value={toggle}>
      <div className="deck" data-scene={scene.id}>
        <Act key={scene.act} scene={scene.id} run={state.run} owner={state.owner} localLink={state.localLink} />
        <footer className="deck-foot">
          <p className="provenance">{scene.act === 'rescue' ? 'Experimental simulation' : 'Simulated demo'}</p>
          <nav aria-label="Scenes">
            {scenes.map(({ id, title }, index) => (
              <button
                key={id} type="button" aria-label={`Scene ${index + 1}: ${title}`} aria-current={index === state.index ? 'step' : undefined}
                data-passed={index < state.index || undefined}
                onClick={event => { event.currentTarget.blur(); setState(current => ({ ...current, index })) }}
              />
            ))}
          </nav>
          <button type="button" className="deck-help" popoverTarget="deck-keys" onClick={event => event.currentTarget.blur()}>Keys</button>
          <div id="deck-keys" popover="auto" className="m-auto rounded-panel border border-line-strong bg-raised p-6 text-ink shadow-overlay">
            <h2 className="display text-2xl">Presenter keys</h2>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5">
              {deckKeys.map(([key, action]) => <div key={key} className="contents"><dt className="font-mono text-accent">{key}</dt><dd>{action}</dd></div>)}
            </dl>
          </div>
        </footer>
      </div>
    </ToggleContext>
  )
}
