import { DomainError } from '../../domain'
import { simulationService } from '../../services/simulation'
import type { ScenarioComparison, SimulationInput } from '../../simulation'
import type { SimulationService } from '../../types/services'
import { Playback, type FrameScheduler, type PlaybackSpeed } from '../playback/controller'
import { compileTrack, type Track } from '../playback/track'
import { draftFromPreset, parseDraft, type Draft, type ParsedDraft, type PresetKey } from './draft'

export type Step = 'configure' | 'running' | 'bottlenecks' | 'proposal' | 'replaying' | 'replayed' | 'compare'
export type PlanKey = 'baseline' | 'recommended'

export interface RunResult {
  readonly id: number
  readonly input: SimulationInput
  readonly comparison: ScenarioComparison
  readonly tracks: Readonly<Record<PlanKey, Track>>
}

export interface SessionState {
  readonly draft: Draft
  readonly parsed: ParsedDraft
  /** The last inputs that could run. They stay on stage while the form is invalid. */
  readonly shown: SimulationInput
  readonly step: Step
  readonly calculating: boolean
  readonly result: RunResult | null
  readonly playback: Playback | null
  readonly runError: string | null
  readonly speed: PlaybackSpeed
}

interface SessionOptions {
  readonly service?: SimulationService
  readonly frames?: FrameScheduler
}

// Below this size a full comparison takes a few milliseconds, so no pending state is needed.
const deferAbove = 20_000

function initialState(draft: Draft, speed: PlaybackSpeed, previous?: SimulationInput): SessionState {
  const parsed = parseDraft(draft)
  const shown = parsed.ok ? parsed.input : previous
  if (!shown) throw new Error('A session must start from a valid scenario.')
  return {
    draft, parsed, shown, step: 'configure', calculating: false,
    result: null, playback: null, runError: null, speed,
  }
}

/** The Crash Test workflow. Calls the engine once per run and plays back its two timelines. */
export class CrashTestSession {
  private state: SessionState
  private readonly listeners = new Set<() => void>()
  private readonly service: SimulationService
  private readonly frames: FrameScheduler | undefined
  private runs = 0

  constructor(preset: PresetKey = 'unexpectedRush', options: SessionOptions = {}) {
    this.service = options.service ?? simulationService
    this.frames = options.frames
    this.state = initialState(draftFromPreset(preset), 1)
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getState = (): SessionState => this.state

  /** Any input change discards results, because they describe the previous inputs. */
  edit(draft: Draft): void {
    this.runs++
    this.state.playback?.dispose()
    this.set(initialState(draft, this.state.speed, this.state.shown))
  }

  selectPreset(preset: PresetKey): void {
    this.edit(draftFromPreset(preset))
  }

  reset(): void {
    this.selectPreset(this.state.draft.preset)
  }

  run(): void {
    const { parsed } = this.state
    if (!parsed.ok || this.state.calculating) return
    const id = ++this.runs
    const { input } = parsed
    const requests = Object.values(input.observedRequests).reduce((sum, count) => sum + count, 0)
    if (input.capacity + requests <= deferAbove) {
      this.calculate(id, input)
      return
    }
    this.set({ ...this.state, calculating: true, runError: null })
    // Let the pending state paint before the synchronous engine call.
    setTimeout(() => { if (id === this.runs) this.calculate(id, input) }, 40)
  }

  optimize(): void {
    if (!this.state.result) return
    this.state.playback?.dispose()
    this.set({ ...this.state, step: 'proposal', playback: null })
  }

  showBottlenecks(): void {
    const { result } = this.state
    if (!result) return
    this.open(result, 'baseline').skip()
  }

  /** Play the same requests against the recommended allocation. */
  replayRecommended(): void {
    const { result } = this.state
    if (result) this.open(result, 'recommended').play()
  }

  compare(): void {
    if (!this.state.result) return
    this.state.playback?.dispose()
    this.set({ ...this.state, step: 'compare', playback: null })
  }

  /** Restart the current playback, or the whole experiment from the comparison. */
  replay(): void {
    const { result, playback } = this.state
    if (playback) playback.restart()
    else if (result) this.open(result, 'baseline').play()
  }

  skip(): void {
    this.state.playback?.skip()
  }

  togglePlayback(): void {
    this.state.playback?.toggle()
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.state.playback?.setSpeed(speed)
    this.set({ ...this.state, speed })
  }

  /** The single next action for the current step. Drives the main button and the keyboard. */
  advance(): void {
    switch (this.state.step) {
      case 'configure': return this.run()
      case 'running':
      case 'replaying': return this.skip()
      case 'bottlenecks': return this.optimize()
      case 'proposal': return this.replayRecommended()
      case 'replayed': return this.compare()
      case 'compare': return this.replay()
    }
  }

  /** Stop the frame loop when the page is left. */
  suspend(): void {
    this.state.playback?.pause()
  }

  private calculate(id: number, input: SimulationInput): void {
    try {
      const comparison = this.service.compareStrategies(input)
      const tracks = {
        baseline: compileTrack(comparison.baseline, input.durationMinutes),
        recommended: compileTrack(comparison.recommended, input.durationMinutes),
      }
      this.open({ id, input, comparison, tracks }, 'baseline').play()
    } catch (error) {
      if (!(error instanceof DomainError)) throw error
      this.set({ ...this.state, calculating: false, runError: error.message })
    }
  }

  private open(result: RunResult, plan: PlanKey): Playback {
    this.state.playback?.dispose()
    const playback = new Playback(result.tracks[plan], {
      speed: this.state.speed, holdOutage: true, ...(this.frames && { frames: this.frames }),
    })
    const active: Step = plan === 'baseline' ? 'running' : 'replaying'
    const done: Step = plan === 'baseline' ? 'bottlenecks' : 'replayed'
    playback.subscribe(() => {
      const step = playback.getFrame().status === 'finished' ? done : active
      if (this.state.playback === playback && this.state.step !== step) this.set({ ...this.state, step })
    })
    this.set({ ...this.state, step: active, calculating: false, runError: null, result, playback })
    return playback
  }

  private set(state: SessionState): void {
    this.state = state
    for (const listener of [...this.listeners]) listener()
  }
}

/** Shared by every visit to the page, so moving between pages keeps the current experiment. */
export const crashTest = new CrashTestSession()
