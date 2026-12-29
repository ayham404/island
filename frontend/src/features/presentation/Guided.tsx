import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { RotateCcw } from 'lucide-react'
import { useMediaQuery } from '../../utils/media'
import type { Desk } from '../last-seat/types'
import { Booths, Crash, Customers, Forecast, Legend, Restored } from './Business'
import { Closing, Dilemma, Flight, Permission } from './Flight'
import { useDeckToggle } from './deck-context'
import { useSequence } from './hooks'
import type { StoryScene } from './story'

interface Props {
  scene: StoryScene
  owner: Desk
  localLink: boolean
  short: boolean
}

function Scene({ scene, beat, owner, localLink }: Props & { beat: number }) {
  switch (scene.id) {
    case 'opening':
    case 'decision':
    case 'dilemma':
    case 'permission':
    case 'event':
    case 'business': {
      const details = {
        opening: 'Only seat 6C remains.',
        decision: 'Both desks are offline. Desk B asks first.',
        dilemma: 'What would you do?',
        permission: 'Only one desk can confirm this seat.',
        event: 'Each ticket becomes one hexagon.',
        business: 'Limited availability · Multiple locations · Unreliable connectivity',
      }
      return (
        <>
          <header className="story-header" data-tone={scene.id === 'dilemma' ? 'warning' : undefined}>
            <h1 className="display">{scene.title}</h1>
            <p>{scene.id === 'permission' && <span className="story-rewind"><RotateCcw /> Before the outage</span>} {details[scene.id]}</p>
          </header>
          {scene.id === 'opening' && <Flight owner={owner} beat={beat} />}
          {scene.id === 'decision' && <Flight owner={owner} beat={beat} decision />}
          {scene.id === 'dilemma' && <Dilemma beat={beat} />}
          {scene.id === 'permission' && <Permission owner={owner} beat={beat} />}
          {scene.id === 'event' && <Legend beat={beat} />}
          {scene.id === 'business' && <Customers beat={beat} />}
        </>
      )
    }
    case 'queue':
    case 'transfer': return <Booths beat={beat} localLink={localLink} transfer={scene.id === 'transfer'} />
    case 'test':
    case 'better': return <Crash beat={beat} improved={scene.id === 'better'} />
    case 'forecast': return <Forecast beat={beat} />
    case 'return': return <Restored beat={beat} />
    case 'closing': return <Closing beat={beat} />
  }
}

export function Guided(props: Props) {
  const { scene, short, localLink } = props
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const holds = useMemo(() => {
    if (reduced || (!localLink && scene.id === 'transfer')) return []
    return short && scene.id !== 'transfer' ? scene.holds.map(delay => delay * 0.75) : scene.holds
  }, [scene, short, reduced, localLink])
  const { sequence, status, beat } = useSequence(holds, true)
  const stage = useRef<HTMLDivElement>(null)
  const paused = useRef<Animation[]>([])
  useDeckToggle(useCallback(() => sequence.toggle(), [sequence]))
  useLayoutEffect(() => {
    if (status === 'paused') {
      paused.current = stage.current?.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running') ?? []
      for (const animation of paused.current) animation.pause()
    } else {
      for (const animation of paused.current) animation.play()
      paused.current = []
    }
  }, [status])
  const moment = reduced ? scene.holds.length : beat
  return (
    <div ref={stage} className="story" data-beat={moment} data-status={status}>
      <Scene {...props} beat={moment} />
    </div>
  )
}
