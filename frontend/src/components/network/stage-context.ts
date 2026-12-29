import { createContext, useContext } from 'react'
import type { Playback } from '../../features/playback/controller'
import type { BranchFrame, LinkState, Track } from '../../features/playback/track'
import type { Flight, StageLayout } from './layout'

export interface StageBranch {
  readonly id: string
  readonly name: string
}

/** What the stage is currently explaining. It selects labels and emphasis, never data. */
export type StageMode = 'ready' | 'running' | 'result' | 'proposal'

export interface ServerView {
  readonly link: LinkState
  readonly title: string
  readonly status: string
}

export interface StageView {
  readonly layout: StageLayout
  readonly branches: readonly StageBranch[]
  readonly mode: StageMode
  readonly playback: Playback | null
  /** Shown when nothing is playing. */
  readonly frames: Readonly<Record<string, BranchFrame>>
  readonly server: ServerView
  readonly track: Track | null
  /** Request positions already known from an earlier run. */
  readonly ghostDemand: boolean
  /** Mark unused rights as stranded. */
  readonly markIdle: boolean
  readonly change: Readonly<Record<string, { readonly from: number; readonly to: number; readonly share: number }>> | null
  readonly flights: readonly Flight[]
  /** Hide activity that has not reached the central server. */
  readonly centralView: boolean
  readonly selected: string | null
  readonly unregistered: boolean
}

export const StageContext = createContext<StageView | null>(null)

export function useStage(): StageView {
  const view = useContext(StageContext)
  if (!view) throw new Error('Stage components must render inside NetworkStage.')
  return view
}
