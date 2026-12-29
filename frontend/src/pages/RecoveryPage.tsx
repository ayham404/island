import { useEffect, useMemo, useState } from 'react'
import { Transport } from '../components/playback/Transport'
import { Figure } from '../components/ui/Figure'
import { Segments } from '../components/ui/Segments'
import { ScenarioSelect } from '../features/crash-test/ConfigPanel'
import { draftFromPreset, parseDraft, type PresetKey } from '../features/crash-test/draft'
import { branchNames } from '../features/crash-test/narrate'
import type { PlanKey } from '../features/crash-test/session'
import { Playback, type PlaybackSpeed } from '../features/playback/controller'
import { useTotals } from '../features/playback/hooks'
import { compileTrack } from '../features/playback/track'
import { EventLog } from '../features/recovery/EventLog'
import { IncidentLanes } from '../features/recovery/IncidentLanes'
import { SyncPanel } from '../features/recovery/SyncPanel'
import { formatCount, formatJod } from '../utils/format'
import { simulationService } from '../services/simulation'
import { enrollmentMarker } from '../offline/database'
import { BlackBoxPanel } from '../features/recovery/BlackBoxPanel'
import { Button } from '../components/ui/Button'

export default function RecoveryPage() {
  const [live, setLive] = useState(() => Boolean(localStorage.getItem(enrollmentMarker)))
  if (live) return <BlackBoxPanel showSimulation={() => setLive(false)} />
  return <SimulationReplay showLive={() => setLive(true)} />
}

function SimulationReplay({ showLive }: { showLive: () => void }) {
  const [preset, setPreset] = useState<PresetKey>('unexpectedRush')
  const [planKey, setPlanKey] = useState<PlanKey>('baseline')
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)

  const { input, plan, playback } = useMemo(() => {
    const parsed = parseDraft(draftFromPreset(preset))
    if (!parsed.ok) throw new Error('A built-in scenario must be valid.')
    const plan = simulationService.compareStrategies(parsed.input)[planKey]
    const playback = new Playback(compileTrack(plan, parsed.input.durationMinutes))
    // Open on the finished incident. The controls replay it.
    playback.skip()
    return { input: parsed.input, plan, playback }
  }, [preset, planKey])
  useEffect(() => { playback.setSpeed(speed) }, [playback, speed])
  useEffect(() => () => playback.pause(), [playback])

  const names = useMemo(() => branchNames(input), [input])
  const totals = useTotals(playback)!

  return (
    <div className="flex flex-1 flex-col gap-6 px-4 py-5 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div className="max-w-2xl min-w-0 flex-1 basis-80">
          <h2 className="text-xl font-semibold tracking-tight md:text-2xl">Replay a simulated outage.</h2>
          <p className="mt-1.5 text-soft">This replay uses the selected Crash Test. Open Black Box for this device’s recorded history.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={showLive}>Black Box</Button>
          <Segments label="Allocation plan" value={planKey} onChange={setPlanKey} options={[{ value: 'baseline', label: 'Current plan' }, { value: 'recommended', label: 'Recommended' }]} />
          <ScenarioSelect value={preset} onChange={setPreset} className="w-64!" />
        </div>
      </div>

      <section aria-label="Simulated incident" className="border-t border-line pt-5">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <h3 className="text-lg font-semibold">Simulation replay</h3>
          <dl className="flex flex-wrap gap-x-9 gap-y-4">
            <Figure label="Outage minutes" value={formatCount(input.durationMinutes)} />
            <Figure label="Requests" value={formatCount(totals.requests)} />
            <Figure label="Confirmed" value={formatCount(totals.confirmed)} />
            <Figure label="Waitlisted" value={formatCount(totals.waitlisted)} tone={totals.waitlisted > 0 ? 'critical' : undefined} />
            <Figure label="Estimated booking value" value={formatJod(totals.confirmed * (input.bookingValueMinor ?? 0))} />
          </dl>
        </div>
        <div className="mt-6"><IncidentLanes playback={playback} names={names} /></div>
        <div className="flex border-t border-line pt-2"><Transport playback={playback} names={names} speed={speed} onSpeed={setSpeed} /></div>
      </section>

      <div className="grid gap-x-12 gap-y-8 border-t border-line pt-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <EventLog plan={plan} playback={playback} names={names} />
        <SyncPanel summary={null} />
      </div>
    </div>
  )
}
