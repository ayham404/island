import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { NetworkStage } from '../../components/network/NetworkStage'
import type { ServerView } from '../../components/network/stage-context'
import { Figure } from '../../components/ui/Figure'
import { simulationService } from '../../services/simulation'
import { formatCount } from '../../utils/format'
import { ScenarioSelect } from '../crash-test/ConfigPanel'
import { draftFromPreset, parseDraft, type PresetKey } from '../crash-test/draft'
import { branchNames } from '../crash-test/narrate'
import type { Playback, PlaybackSpeed } from '../playback/controller'
import { usePlaybackValue, useTotals } from '../playback/hooks'
import { restingFrame } from '../playback/track'
import { EventLog } from '../recovery/EventLog'
import { SyncPanel } from '../recovery/SyncPanel'
import { insightsOf } from './insights'
import { RecorderControls } from './RecorderControls'
import { record } from './recorder'
import { WhatIf } from './WhatIf'

const server: ServerView = { link: 'connected', title: 'Central server', status: 'Connected' }

/** Replays an incident produced by the simulation engine, recovery included. */
export function SimulatedRecorder({ actions }: { actions?: ReactNode }) {
  const [preset, setPreset] = useState<PresetKey>('unexpectedRush')
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)
  const { recording, stage } = useMemo(() => {
    const parsed = parseDraft(draftFromPreset(preset))
    if (!parsed.ok) throw new Error('A built-in scenario must be valid.')
    const { input } = parsed
    const plan = simulationService.simulate(input, input.currentAllocation)
    const recording = record(input, plan)
    // Open on the finished incident. The controls replay it.
    recording.playback.skip()
    const branches = [...branchNames(input)].map(([id, name]) => ({ id, name }))
    return {
      recording,
      stage: {
        branches,
        bounds: branches.map(({ id }) => ({ id, plans: [{ rights: plan.allocation[id]!, waiting: plan.byBranch[id]!.waitlisted }] })),
        frames: Object.fromEntries(branches.map(({ id }) => [id, restingFrame(plan.allocation[id]!)])),
      },
    }
  }, [preset])
  const { input, plan, playback, recovery } = recording
  useEffect(() => { playback.setSpeed(speed) }, [playback, speed])
  useEffect(() => () => playback.pause(), [playback])

  const totals = useTotals(playback)!
  const delivered = usePlaybackValue(playback, source => source.getFrame().delivered, null)
  const received = recovery.countsAt(delivered ?? 0)
  const readServer = useCallback((source: Playback) => {
    const count = source.getFrame().delivered
    return count === null ? null : count === recovery.deliveries ? 'Everything reconciled' : `Received ${count} of ${recovery.deliveries}`
  }, [recovery])

  return (
    <div className="flex flex-1 flex-col gap-6 px-4 py-5 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div className="max-w-3xl min-w-0 flex-1 basis-80">
          <h2 className="display text-3xl md:text-4xl">Replay a simulated outage.</h2>
          <p className="provenance mt-2 max-sm:whitespace-normal">Demo recording from the simulation engine, not a real incident</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">{actions}<ScenarioSelect value={preset} onChange={setPreset} className="w-64!" /></div>
      </div>

      <section aria-label="Simulated incident" className="grid gap-5">
        <dl className="flex flex-wrap gap-x-10 gap-y-4">
          <Figure label="Requests" value={formatCount(totals.requests)} />
          <Figure label="Confirmed at branches" value={formatCount(totals.confirmed)} />
          <Figure label="Waitlisted" value={formatCount(totals.waitlisted)} tone={totals.waitlisted > 0 ? 'critical' : undefined} />
          <Figure label="Confirmed at the server" value={delivered === null ? '—' : formatCount(received.confirmed)} />
          <Figure label="Repeats ignored" value={delivered === null ? '—' : formatCount(received.duplicates)} />
        </dl>
        <div className="h-[26.5rem] md:h-[clamp(22rem,48vh,40rem)]">
          <NetworkStage label="Recorded network" {...stage} server={server} mode="running" playback={playback} track={playback.track} readServer={readServer} />
        </div>
        <RecorderControls recording={recording} speed={speed} onSpeed={setSpeed} />
      </section>

      <section aria-label="Findings" className="grid gap-2 border-t border-line pt-6">
        <h3 className="display text-2xl">Findings</h3>
        <ul className="grid gap-1.5 text-lg">{insightsOf(recording).map(line => <li key={line}>{line}</li>)}</ul>
      </section>
      <WhatIf key={preset} input={input} plan={plan} />
      <div className="grid gap-x-12 gap-y-8 border-t border-line pt-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <EventLog plan={plan} playback={playback} names={branchNames(input)} />
        <SyncPanel summary={null} />
      </div>
    </div>
  )
}
