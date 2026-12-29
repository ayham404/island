import { ArrowRight, Keyboard, Maximize, Minimize, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { usePresentation } from '../app/presentation'
import type { BranchBounds } from '../components/network/layout'
import { NetworkStage } from '../components/network/NetworkStage'
import type { ServerView, StageMode } from '../components/network/stage-context'
import { Transport } from '../components/playback/Transport'
import { Button, IconButton } from '../components/ui/Button'
import { Figure } from '../components/ui/Figure'
import { ComparisonView } from '../features/crash-test/ComparisonView'
import { ConfigPanel, ScenarioSelect } from '../features/crash-test/ConfigPanel'
import { isModified } from '../features/crash-test/draft'
import {
  branchNames, narrateComparison, narrateProposal, narrateReady, narrateResult, narrateRunning, type Narration,
} from '../features/crash-test/narrate'
import { crashTest, type SessionState, type Step } from '../features/crash-test/session'
import { Stepper } from '../features/crash-test/Stepper'
import { shortcuts, useShortcuts } from '../features/crash-test/useShortcuts'
import { usePlaybackValue, useTotals } from '../features/playback/hooks'
import { restingFrame } from '../features/playback/track'
import { formatCount, formatPercent } from '../utils/format'
import { simulationService } from '../services/simulation'
import type { SimulationInput } from '../simulation'

const mainAction: Readonly<Record<Step, string>> = {
  configure: 'Run Crash Test',
  running: 'Skip to results',
  bottlenecks: 'Optimize Allocation',
  proposal: 'Replay same demand',
  replaying: 'Skip to results',
  replayed: 'Compare Strategies',
  compare: 'Replay experiment',
}

const stageMode: Readonly<Record<Step, StageMode>> = {
  configure: 'ready', running: 'running', bottlenecks: 'result', proposal: 'proposal',
  replaying: 'running', replayed: 'result', compare: 'result',
}

/** Presentation mode widens the margins. Important, because responsive variants sort later. */
const gutter = 'in-data-presenting:px-10!'

const server: ServerView = { link: 'connected', title: 'Central server', status: 'Connected' }

/** Room for both allocations and their queues, so the scale never changes mid-experiment. */
function stageBounds(input: SimulationInput): readonly BranchBounds[] {
  const { capacity, hourlyDemand, currentAllocation, observedRequests, durationMinutes } = input
  const { recommended } = simulationService.recommendAllocation(
    { capacity, hourlyDemand, forecastMinutes: durationMinutes }, currentAllocation,
  )
  return (input.branches ?? []).map(({ id }) => ({
    id,
    plans: [currentAllocation[id]!, recommended[id]!].map(rights => ({
      rights, waiting: Math.max(0, observedRequests[id]! - rights),
    })),
  }))
}

function useNarration({ step, result, playback, parsed }: SessionState, input: SimulationInput): Narration {
  // A milestone changes the text, so follow only the number of milestones already passed.
  const passed = usePlaybackValue(playback, source => {
    const { cursor } = source.getFrame()
    return source.track.milestones.filter(milestone => milestone.sequence <= cursor).length
  }, 0)
  if (!parsed.ok) return { headline: 'This scenario cannot run yet.', detail: Object.values(parsed.errors)[0] ?? '' }
  if (!result) return narrateReady(input)
  switch (step) {
    case 'configure': return narrateReady(input)
    case 'running':
    case 'replaying': {
      const track = result.tracks[step === 'running' ? 'baseline' : 'recommended']
      const cursor = track.milestones[passed - 1]?.sequence ?? 1
      return narrateRunning(input, track, cursor, step === 'replaying')
    }
    case 'bottlenecks': return narrateResult(input, result.comparison.baseline)
    case 'replayed': return narrateResult(input, result.comparison.recommended)
    case 'proposal': return narrateProposal(result)
    case 'compare': return narrateComparison(result)
  }
}

function StageFigures({ session, input }: { session: SessionState; input: SimulationInput }) {
  const { step, result, playback } = session
  const totals = useTotals(playback)
  if (step === 'compare' || !session.parsed.ok) return null
  if (step === 'proposal' && result) {
    const { difference } = result.comparison.recommendation
    const moved = Object.values(difference).reduce((sum, change) => sum + Math.max(0, change), 0)
    return (
      <>
        <Figure label="Rights to move" value={formatCount(moved)} />
        <Figure label="Total rights" value={formatCount(input.capacity)} note="unchanged" />
      </>
    )
  }
  if (step === 'configure' || !result || !totals) {
    return (
      <>
        <Figure label="Total rights" value={formatCount(input.capacity)} />
        <Figure label="Outage minutes" value={formatCount(input.durationMinutes)} />
        <Figure label="Incoming requests" value={formatCount(Object.values(input.observedRequests).reduce((sum, count) => sum + count, 0))} />
      </>
    )
  }
  const settled = step === 'bottlenecks' || step === 'replayed'
  const { stranded } = result.comparison[step === 'bottlenecks' ? 'baseline' : 'recommended']
  return (
    <>
      <Figure label="Fulfilled" value={formatPercent(totals.fulfillmentPercent === null ? null : settled ? totals.fulfillmentPercent : Math.round(totals.fulfillmentPercent))} />
      <Figure label="Confirmed" value={formatCount(totals.confirmed)} />
      <Figure label="Waitlisted" value={formatCount(totals.waitlisted)} tone={totals.waitlisted > 0 ? 'critical' : undefined} />
      <Figure
        label={settled ? 'Unused rights' : 'Rights left'} value={formatCount(totals.remaining)}
        tone={settled && stranded > 0 ? 'offline' : undefined} note={settled && stranded > 0 ? `${formatCount(stranded)} stranded` : undefined}
      />
    </>
  )
}

function ShortcutHelp() {
  return (
    <>
      <IconButton label="Keyboard shortcuts" popoverTarget="crash-test-shortcuts"><Keyboard aria-hidden="true" /></IconButton>
      <div id="crash-test-shortcuts" popover="auto" className="m-auto rounded-panel border border-line-strong bg-raised p-6 text-ink shadow-overlay">
        <h2 className="text-lg font-semibold">Keyboard shortcuts</h2>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5">
          {shortcuts.map(([key, action]) => (
            <div key={key} className="contents"><dt className="font-mono text-sm text-accent">{key}</dt><dd>{action}</dd></div>
          ))}
        </dl>
      </div>
    </>
  )
}

export default function CrashTestPage() {
  const session = useSyncExternalStore(crashTest.subscribe, crashTest.getState)
  const presentation = usePresentation()
  const { presenting } = presentation
  const { draft, parsed, step, result, playback, calculating, runError, speed } = session
  useShortcuts(presentation)
  useEffect(() => () => crashTest.suspend(), [])

  const input = result?.input ?? session.shown
  const bounds = useMemo(() => stageBounds(input), [input])
  const names = useMemo(() => branchNames(input), [input])
  const branches = useMemo(() => [...names].map(([id, name]) => ({ id, name })), [names])
  const plan = step === 'proposal' || step === 'replaying' || step === 'replayed' ? 'recommended' : 'baseline'
  const frames = useMemo(() => {
    const allocation = result?.comparison[plan].allocation ?? input.currentAllocation
    return Object.fromEntries(Object.entries(allocation).map(([id, rights]) => [id, restingFrame(rights)]))
  }, [result, input, plan])
  const change = useMemo(() => result && Object.fromEntries(Object.keys(result.input.currentAllocation).map(id => [id, {
    from: result.comparison.recommendation.original[id]!, to: result.comparison.recommendation.recommended[id]!, share: result.comparison.recommendation.weights[id]!,
  }])), [result])

  return (
    <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
      <section aria-label="Experiment" className={`order-1 flex min-w-0 flex-1 flex-col lg:order-2 lg:overflow-y-auto ${presenting ? 'min-h-dvh lg:min-h-0' : ''}`}>
        <div className={`flex flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-4 md:px-6 ${gutter}`}>
          <div className="min-w-0 flex-1 basis-full md:basis-96"><Stepper step={step} hasResult={result !== null} /></div>
          <div className={`min-w-0 flex-1 md:max-w-64 ${presenting ? '' : 'lg:hidden'}`}>
            <ScenarioSelect value={draft.preset} onChange={preset => crashTest.selectPreset(preset)} />
          </div>
          <div className="-mr-2.5 flex">
            <IconButton label="Reset scenario" disabled={step === 'configure' && !isModified(draft)} onClick={() => crashTest.reset()}><Undo2 aria-hidden="true" /></IconButton>
            <span className="hidden md:contents"><ShortcutHelp /></span>
            <IconButton label={presenting ? 'Exit presentation' : 'Present fullscreen'} onClick={presenting ? presentation.exit : presentation.enter}>
              {presenting ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
        <ExperimentBody
            session={session} input={input}
            stage={step === 'compare' && result ? <ComparisonView key={result.id} result={result} /> : (
              <NetworkStage
                label="Branch network" bounds={bounds} branches={branches} frames={frames} server={server}
                mode={stageMode[step]} playback={playback} track={playback && result ? result.tracks[plan] : null}
                ghostDemand={plan === 'recommended'} change={change} dimmed={!parsed.ok}
                markIdle={(step === 'bottlenecks' || step === 'replayed') && (result?.comparison[plan].stranded ?? 0) > 0}
              />
            )}
          />
        <div className={`sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 flex min-h-17 flex-wrap items-center gap-x-1 gap-y-1 border-t border-line bg-water px-4 py-3 sm:gap-x-4 md:bottom-0 md:px-6 ${gutter} ${presenting ? 'bottom-0!' : ''}`}>
          {playback && <Transport playback={playback} names={names} speed={speed} onSpeed={value => crashTest.setSpeed(value)} />}
          <div className="ml-auto flex items-center gap-2 max-sm:flex-1 max-sm:justify-end">
            {step === 'bottlenecks' && <Button onClick={() => crashTest.compare()} className="hidden xl:inline-flex">Compare Strategies</Button>}
            <Button
              kind={step === 'running' || step === 'replaying' ? 'secondary' : 'primary'} data-main-action="" className="min-w-44"
              disabled={!parsed.ok || calculating} onClick={() => crashTest.advance()}
            >
              {calculating ? 'Calculating…' : mainAction[step]}
              {!calculating && step !== 'running' && step !== 'replaying' && <ArrowRight aria-hidden="true" />}
            </Button>
          </div>
        </div>
      </section>
      {!presenting && (
        <aside className="order-2 border-t border-line bg-surface p-4 md:p-6 lg:order-1 lg:w-84 lg:shrink-0 lg:overflow-y-auto lg:border-t-0 lg:border-r lg:p-5">
          <ConfigPanel draft={draft} parsed={parsed} runError={runError} onEdit={next => crashTest.edit(next)} onPreset={preset => crashTest.selectPreset(preset)} />
        </aside>
      )}
    </div>
  )
}

function ExperimentBody({ session, input, stage }: { session: SessionState; input: SimulationInput; stage: React.ReactNode }) {
  const { headline, detail } = useNarration(session, input)
  return (
    <div className={`flex flex-1 flex-col px-4 md:px-6 ${gutter}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4 pt-4 pb-3 md:min-h-24 in-data-presenting:pb-6!">
        <div aria-live="polite" className="max-w-2xl min-w-0 flex-1 basis-80 in-data-presenting:max-w-5xl">
          <h2 className="text-xl font-semibold tracking-tight 2xl:text-2xl in-data-presenting:text-[clamp(2rem,2.6vw,3.25rem)]! in-data-presenting:leading-[1.1]!">{headline}</h2>
          <p className="mt-1.5 text-soft in-data-presenting:mt-3 in-data-presenting:text-xl">{detail}</p>
        </div>
        <dl className="flex gap-7 in-data-presenting:gap-12"><StageFigures session={session} input={input} /></dl>
      </div>
      <div className="flex min-h-0 flex-1 flex-col pb-4">{stage}</div>
    </div>
  )
}
