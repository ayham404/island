import { useCallback, useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import { navigate } from '../app/router'
import type { Desk } from '../features/last-seat/types'
import { BlackBoxAct, CloseAct, CrashTestAct, LastSeatAct, RescueAct, StrategiesAct } from '../features/presentation/acts'
import { ToggleContext, type ActProps } from '../features/presentation/deck-context'
import { actionFor, deckKeys, deckIndex, scenes, type DeckAction, type Scene } from '../features/presentation/scenes'
import { Guided } from '../features/presentation/Guided'
import { storyScenes, shortScenes } from '../features/presentation/story'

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

type Deck = readonly { id: string; title: string }[]

function advance(state: DeckState, action: DeckAction, deck: Deck): DeckState {
  const { index, run, owner, localLink } = state
  switch (action) {
    case 'next': return index === deck.length - 1 ? state : { ...state, index: index + 1 }
    case 'previous': return index === 0 ? state : { ...state, index: index - 1 }
    // Home also undoes the owner and link choices, so every talk starts the same way.
    case 'first': return { ...opening, run: run + 1 }
    case 'restart': return { ...state, run: run + 1 }
    // Ownership only changes while both desks are connected, so go back to that moment.
    case 'owner': return index < 4 ? { ...state, index: 0, run: run + 1, owner: owner === 'A' ? 'B' : 'A' } : state
    case 'link': return ['queue', 'transfer', 'runs-out', 'rescue'].includes(deck[index]!.id) ? { ...state, run: run + 1, localLink: !localLink } : state
    default: return state
  }
}

export default function PresentPage() {
  const [mode] = useState(() => {
    const query = new URLSearchParams(window.location.search)
    return query.has('classic') ? 'classic' : query.has('short') ? 'short' : 'full'
  })
  const deck = mode === 'classic' ? scenes : mode === 'short' ? shortScenes : storyScenes
  const [state, setState] = useState<DeckState>(() => {
    const saved = window.history.state?.islandDeck
    return {
      ...opening, index: deckIndex(window.location.hash, deck.length),
      owner: saved?.owner === 'B' ? 'B' : 'A', localLink: saved?.localLink !== false,
    }
  })
  const toggle = useRef<(() => void) | null>(null)
  const scene = deck[state.index]!
  const legacy = mode === 'classic' ? scenes[state.index] : undefined
  const Act = legacy && acts[legacy.act]
  const guide = (mode === 'short' ? shortScenes : storyScenes)[state.index]!
  const help = useRef<HTMLDivElement>(null)

  const perform = useCallback((action: DeckAction) => {
    if (action === 'help') help.current?.togglePopover()
    else if (action === 'toggle') toggle.current?.()
    else if (action === 'fullscreen') {
      void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {})
    } else if (action === 'exit') {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      navigate('/dashboard')
    } else setState(current => advance(current, action, deck))
  }, [deck])

  // Attached before paint, so a key pressed as the page appears still counts.
  useLayoutEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const action = actionFor(event.key)
      if (!action) return
      // An open help panel closes first.
      if (help.current?.matches(':popover-open') && action !== 'help') {
        if (action === 'exit') help.current.hidePopover()
        return
      }
      event.preventDefault()
      // Holding a key must not race through the talk.
      if (!event.repeat) perform(action)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [perform])

  useLayoutEffect(() => {
    window.history.replaceState({ islandDeck: { owner: state.owner, localLink: state.localLink } }, '',
      `/present${window.location.search}#${state.index + 1}`)
  }, [state.index, state.owner, state.localLink])

  return (
    <ToggleContext value={toggle}>
      <div className="deck" data-scene={scene.id} data-mode={mode}>
        {Act && legacy ? <Act key={legacy.act} scene={legacy.id} run={state.run} owner={state.owner} localLink={state.localLink} />
          : <Guided key={`${scene.id}-${state.run}`} scene={guide} owner={state.owner} localLink={state.localLink} short={mode === 'short'} />}
        <footer className="deck-foot">
          <p className="provenance">{['rescue', 'runs-out', 'queue', 'transfer'].includes(scene.id) ? 'Experimental simulation' : scene.id === 'business' ? 'Business proposal' : 'Simulated demo'}</p>
          <nav aria-label="Scenes">
            {deck.map(({ id, title }, index) => (
              <button
                key={id} type="button" aria-label={`Scene ${index + 1}: ${title}`} aria-current={index === state.index ? 'step' : undefined}
                data-passed={index < state.index || undefined}
                onClick={event => { event.currentTarget.blur(); setState(current => ({ ...current, index })) }}
              />
            ))}
          </nav>
          <button type="button" className="deck-help" popoverTarget="deck-keys" onClick={event => event.currentTarget.blur()}>Keys</button>
          <div ref={help} id="deck-keys" popover="auto" className="m-auto rounded-panel border border-line-strong bg-raised p-6 text-ink shadow-overlay">
            <div className="story-help">
              <div><h2 className="display text-2xl">Presenter keys</h2>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5">
              {deckKeys.map(([key, action]) => <div key={key} className="contents"><dt className="font-mono text-accent">{key}</dt><dd>{action}</dd></div>)}
            </dl></div>
              <section><h2 className="display text-2xl">Jump to a scene</h2>
                {deck.map(({ id, title }, index) => <button type="button" key={id}
                  aria-current={index === state.index ? 'step' : undefined}
                  onClick={() => { help.current?.hidePopover(); setState(current => ({ ...current, index, run: current.run + 1 })) }}>
                  {index + 1} · {title}
                </button>)}
              </section>
            </div>
          </div>
        </footer>
      </div>
    </ToggleContext>
  )
}
