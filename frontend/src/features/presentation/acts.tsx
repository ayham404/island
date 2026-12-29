import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { IslandMark } from '../../components/brand/IslandMark'
import type { BranchBounds } from '../../components/network/layout'
import { NetworkStage } from '../../components/network/NetworkStage'
import type { ServerView } from '../../components/network/stage-context'
import { simulationService } from '../../services/simulation'
import type { PlanResult } from '../../simulation'
import { plural } from '../../utils/format'
import { chapterAt, record } from '../black-box/recorder'
import { branchNames, narrateResult, narrateRunning } from '../crash-test/narrate'
import { LastSeatStage } from '../last-seat/LastSeatStage'
import { describeRun, lastSeatStory, type StoryMoment } from '../last-seat/story'
import { Playback } from '../playback/controller'
import { usePlaybackStatus, usePlaybackValue, useTotals } from '../playback/hooks'
import { compileTrack, restingFrame } from '../playback/track'
import { readinessInput } from '../readiness/scenarios'
import { compareReadiness } from '../readiness/source'
import { StrategyRange } from '../readiness/StrategyRange'
import { RescueStage } from '../smart-rescue/RescueStage'
import { describeRescue, rescueHolds, rescueStory } from '../smart-rescue/story'
import { useDeckToggle, type ActProps } from './deck-context'
import { useSequence } from './hooks'

function Lines({ headline, detail, tone, children }: {
  headline: string; detail: string; tone?: 'offline' | undefined; children?: ReactNode
}) {
  return (
    <header className="deck-lines">
      <div aria-live="polite">
        <h1 key={headline} className="display" data-tone={tone}>{headline}</h1>
        <p>{detail}</p>
      </div>
      {children}
    </header>
  )
}

const lastSeatScenes: Partial<Record<ActProps['scene'], { readonly moments: readonly StoryMoment[]; readonly holds: readonly number[] }>> = {
  seat: { moments: ['ready'], holds: [] },
  lost: { moments: ['ready', 'cut'], holds: [450] },
  who: { moments: ['cut', 'first-asks', 'first-result', 'second-asks', 'second-result'], holds: [900, 1300, 2000, 1300] },
  zero: { moments: ['second-result', 'returning', 'reconciled'], holds: [450, 2200] },
}

export function LastSeatAct({ scene, run, owner }: ActProps) {
  const { moments, holds } = lastSeatScenes[scene]!
  const story = useMemo(() => lastSeatStory(owner), [owner])
  const { sequence, beat, status } = useSequence(holds, true, run)
  useDeckToggle(useCallback(() => sequence.toggle(), [sequence]))
  const view = story[moments[beat]!]
  const { report, link, lastSeat } = view
  const held = report?.confirmed === 1 && report.doubleBookings === 0
  const headline = scene === 'seat' ? 'One seat. Two customers.'
    : scene === 'lost' ? (link === 'offline' ? 'Connection lost.' : 'One seat. Two customers.')
      : scene === 'who' ? `Who gets seat ${lastSeat}?`
        : held ? 'One confirmation. Zero double bookings.' : 'The connection returns.'
  const detail = report ? `Desk ${owner} held the seat before the outage. Who asked first did not matter.` : describeRun(view)
  return (
    <>
      <Lines headline={headline} detail={detail} tone={headline === 'Connection lost.' ? 'offline' : undefined} />
      <div className="fit" data-paused={(status === 'paused' && beat > 0) || undefined}><LastSeatStage view={view} /></div>
    </>
  )
}

const still: readonly number[] = []

export function RescueAct({ scene, run, localLink }: ActProps) {
  const story = useMemo(() => rescueStory(localLink), [localLink])
  const holds = useMemo(() => scene === 'rescue' ? rescueHolds(localLink) : still, [scene, localLink])
  const { sequence, beat, status } = useSequence(holds, true, run)
  useDeckToggle(useCallback(() => sequence.toggle(), [sequence]))
  const view = story[beat]!
  return (
    <>
      <Lines {...describeRescue(view)} />
      <div className="fit" data-paused={(status === 'paused' && beat > 0) || undefined}><RescueStage view={view} /></div>
    </>
  )
}

const names = branchNames(readinessInput)
const branches = [...names].map(([id, name]) => ({ id, name }))
const server: ServerView = { link: 'connected', title: 'Central server', status: 'Connected' }
const boundsOf = (plan: PlanResult): readonly BranchBounds[] =>
  branches.map(({ id }) => ({ id, plans: [{ rights: plan.allocation[id]!, waiting: plan.byBranch[id]!.waitlisted }] }))
const restingFrames = (plan: PlanResult) =>
  Object.fromEntries(branches.map(({ id }) => [id, restingFrame(plan.allocation[id]!)]))

export function CrashTestAct({ run }: ActProps) {
  const { plan, playback, bounds, frames } = useMemo(() => {
    const plan = simulationService.simulate(readinessInput, readinessInput.currentAllocation)
    const playback = new Playback(compileTrack(plan, readinessInput.durationMinutes), { holdOutage: true })
    return { plan, playback, bounds: boundsOf(plan), frames: restingFrames(plan) }
  }, [])
  useEffect(() => {
    playback.restart()
    return () => playback.pause()
  }, [playback, run])
  useDeckToggle(useCallback(() => playback.toggle(), [playback]))
  const finished = usePlaybackStatus(playback) === 'finished'
  const passed = usePlaybackValue(playback, source => source.track.milestones.findLast(item => item.sequence <= source.getFrame().cursor)?.sequence ?? 1, 1)
  const { confirmed, waitlisted } = useTotals(playback)!
  return (
    <>
      <Lines
        headline="Could we have prevented this?"
        detail={finished ? narrateResult(readinessInput, plan).headline : narrateRunning(readinessInput, playback.track, passed, false).headline}
      >
        <dl className="deck-counts">
          <div><dd data-tone="confirmed">{confirmed}</dd><dt>served</dt></div>
          <div><dd data-tone={waitlisted > 0 ? 'waitlisted' : undefined}>{waitlisted}</dd><dt>waiting</dt></div>
        </dl>
      </Lines>
      <div className="deck-network">
        <NetworkStage
          label="Simulated outage" bounds={bounds} branches={branches} frames={frames} server={server}
          mode={finished ? 'result' : 'running'} playback={playback} track={playback.track} markIdle={finished && plan.stranded > 0}
        />
      </div>
    </>
  )
}

export function StrategiesAct() {
  const comparison = compareReadiness()
  const { equal, forecast, robust } = comparison
  const share = (value: number | null | undefined) => `${Math.round(value ?? 0)}%`
  return (
    <>
      <Lines
        headline="Test the plan before the outage."
        detail={`A good forecast lifts ${share(equal.scenarios[0]?.fulfillment)} to ${share(forecast.scenarios[0]?.fulfillment)}. A wrong one costs us: ${share(forecast.worstCase)}. The robust plan holds ${share(robust.worstCase)}.`}
      />
      <div className="deck-ranges"><StrategyRange comparison={comparison} names={names} /></div>
    </>
  )
}

export function BlackBoxAct({ run }: ActProps) {
  const { recording, bounds, frames, start } = useMemo(() => {
    const plan = simulationService.simulate(readinessInput, readinessInput.currentAllocation)
    const recording = record(readinessInput, plan)
    // Open on the last moments of the outage, then watch the connection return.
    return { recording, bounds: boundsOf(plan), frames: restingFrames(plan), start: Math.max(0, recording.restoredAt - 0.09) }
  }, [])
  const { playback, recovery, chapters, restoredAt } = recording
  useEffect(() => {
    playback.seekShare(start)
    playback.play()
    return () => playback.pause()
  }, [playback, start, run])
  useDeckToggle(useCallback(() => {
    if (playback.getFrame().status === 'finished') playback.seekShare(start)
    playback.toggle()
  }, [playback, start]))
  const delivered = usePlaybackValue(playback, source => source.getFrame().delivered, null)
  const chapter = usePlaybackValue(playback, source => chapterAt(chapters, source.getFrame().share), 0)
  const counts = recovery.countsAt(delivered ?? 0)
  const done = delivered === recovery.deliveries
  const readServer = useCallback((source: Playback) => {
    const received = source.getFrame().delivered
    return received === null ? null : received === recovery.deliveries ? 'Everything reconciled' : `Received ${received} of ${recovery.deliveries}`
  }, [recovery])
  return (
    <>
      <Lines
        headline={delivered === null ? 'The Black Box remembers.' : done && counts.confirmed + counts.waitlisted === recording.plan.requests ? 'Every recorded request reconciled.' : 'The network returns.'}
        detail={done ? `${plural(counts.duplicates, 'message')} arrived twice. None became a second booking.` : chapters[chapter]!.title}
      >
        <dl className="deck-counts">
          <div><dd data-tone="confirmed">{counts.confirmed}</dd><dt>confirmed</dt></div>
          <div><dd data-tone={counts.waitlisted > 0 ? 'waitlisted' : undefined}>{counts.waitlisted}</dd><dt>waiting</dt></div>
          <div><dd>{counts.duplicates}</dd><dt>repeats ignored</dt></div>
        </dl>
      </Lines>
      <div className="deck-network">
        <NetworkStage
          label="Simulated recovery" bounds={bounds} branches={branches} frames={frames} server={server}
          mode="running" playback={playback} track={playback.track} readServer={readServer}
        />
      </div>
      <ol className="deck-tape" aria-label="Recorded incident">
        <span className="deck-tape-recovery" style={{ left: `${restoredAt * 100}%` }} />
        {chapters.map(({ id, share, kind, title }, index) => (
          <li key={id} data-kind={kind} data-passed={index <= chapter || undefined} style={{ left: `${share * 100}%` }}><span className="sr-only">{title}</span></li>
        ))}
      </ol>
    </>
  )
}

export function CloseAct() {
  return (
    <div className="deck-close">
      <IslandMark className="deck-close-mark" />
      <h1 className="display">ISLAND</h1>
      <p>Business continues when the network doesn’t.</p>
    </div>
  )
}
