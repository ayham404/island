import { ArrowRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { RouteLink } from '../app/RouteLink'
import type { BranchBounds } from '../components/network/layout'
import { NetworkStage } from '../components/network/NetworkStage'
import type { ServerView, StageBranch } from '../components/network/stage-context'
import { StatusGlyph, statusLabels } from '../components/network/StatusGlyph'
import { Transport } from '../components/playback/Transport'
import { Segments } from '../components/ui/Segments'
import { describeRisk, framesWithoutData } from '../features/command-center/network'
import { formatClock, useConnectivity } from '../features/connectivity/connectivity'
import { Playback, type PlaybackSpeed } from '../features/playback/controller'
import { ReadinessPanel } from '../features/readiness/ReadinessPanel'
import { useBranchFrame, usePlaybackValue } from '../features/playback/hooks'
import { compileTrack, restingFrame, serverFrame, type BranchFrame } from '../features/playback/track'
import { formatCount, missing } from '../utils/format'
import { simulationService } from '../services/simulation'
import { scenarioPresets, type SimulationInput } from '../simulation'

type Source = 'preview' | 'live'
type Perspective = 'branches' | 'central'

const preset = scenarioPresets.unexpectedRush
const input: SimulationInput = preset.input
const branches: readonly StageBranch[] = input.branches ?? []
const branchIds = branches.map(branch => branch.id)
const names = new Map(branches.map(branch => [branch.id, branch.name]))
const previewServer: ServerView = { link: 'connected', title: 'Central server', status: 'Connected' }
const emptyFrames = framesWithoutData(branchIds)

interface LedgerRowProps {
  readonly branch: StageBranch
  readonly playback: Playback | null
  readonly fallback: BranchFrame
  readonly central: boolean
  readonly selected: boolean
  readonly onSelect: () => void
}

function LedgerRow({ branch, playback, fallback, central, selected, onSelect }: LedgerRowProps) {
  const local = useBranchFrame(playback, branch.id, fallback)
  const isolated = local.link === 'isolated'
  const frame = central ? serverFrame(local) : local
  const minute = usePlaybackValue(playback, source => source.getFrame().minute, 0)
  const withoutData = playback === null
  // While isolated, the server only knows the state from the moment the link dropped.
  const hidden = withoutData || (central && isolated)
  return (
    <tr className={selected ? 'bg-raised' : undefined}>
      <th scope="row">
        <button type="button" aria-pressed={selected} onClick={onSelect} className="rounded-control font-semibold">{branch.name}</button>
      </th>
      <td className="text-left!">
        <span className="inline-flex items-center gap-2 whitespace-nowrap"><StatusGlyph status={frame.status} />{statusLabels[frame.status]}</span>
      </td>
      <td className="hidden sm:table-cell">{withoutData ? missing : formatCount(frame.allocation)}</td>
      <td>{withoutData ? missing : central && isolated ? <>{formatCount(frame.allocation)} <span className="text-soft">last known</span></> : formatCount(frame.remaining)}</td>
      <td className="hidden sm:table-cell">{hidden ? missing : formatCount(frame.confirmed)}</td>
      <td className={`hidden sm:table-cell ${!hidden && frame.waitlisted > 0 ? 'text-critical' : ''}`}>{hidden ? missing : formatCount(frame.waitlisted)}</td>
      <td className="whitespace-nowrap">{withoutData ? missing : isolated ? 'Minute 0' : playback.getFrame().progress > 0 ? `Minute ${minute}` : 'Now'}</td>
    </tr>
  )
}

export default function CommandCenterPage() {
  const [source, setSource] = useState<Source>('preview')
  const [perspective, setPerspective] = useState<Perspective>('branches')
  const [selected, setSelected] = useState<string | null>(null)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)
  const { status, lastContact } = useConnectivity()

  const { plan, preview } = useMemo(() => {
    const plan = simulationService.simulate(input, input.currentAllocation)
    return { plan, preview: new Playback(compileTrack(plan, input.durationMinutes)) }
  }, [])
  useEffect(() => () => preview.pause(), [preview])

  const live = source === 'live'
  const playback = live ? null : preview
  const central = !live && perspective === 'central'
  const frames = useMemo(() => live ? emptyFrames
    : Object.fromEntries(branchIds.map(id => [id, restingFrame(plan.allocation[id]!)])), [live, plan])
  const bounds = useMemo<readonly BranchBounds[]>(() => branchIds.map(id => ({
    id, plans: [{ rights: plan.allocation[id]!, waiting: plan.byBranch[id]!.waitlisted }],
  })), [plan])
  const server: ServerView = !live ? previewServer : {
    link: status === 'online' ? 'connected' : 'unknown', title: 'Central server',
    status: status === 'online' ? 'Connected' : status === 'checking' ? 'Checking…'
      : lastContact ? `Last contact ${formatClock(lastContact)}` : 'Unavailable',
  }
  const { headline, detail } = live ? {
    headline: 'Live branch data is not connected yet.',
    detail: 'The server status is real. Branch counts need an operator sign-in, which this page does not have yet.',
  } : describeRisk(input, plan)

  return (
    <div className="flex flex-1 flex-col px-4 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4 pt-5 pb-3">
        <div className="max-w-3xl min-w-0 flex-1 basis-80">
          <h2 className="display text-3xl md:text-4xl">{headline}</h2>
          <p className="mt-1.5 text-soft">{detail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segments label="Data source" value={source} onChange={setSource} options={[{ value: 'preview', label: 'Simulation preview' }, { value: 'live', label: 'Live' }]} />
          <RouteLink to="/crash-test" className="button" data-kind="primary">Open Crash Test<ArrowRight aria-hidden="true" /></RouteLink>
        </div>
      </div>

      <div className="flex min-h-[clamp(20rem,54vh,42rem)] flex-1 flex-col pt-2">
        <NetworkStage
          label={live ? 'Live network' : 'Simulated network'} bounds={bounds} branches={branches} frames={frames} server={server}
          mode={live ? 'ready' : 'running'} playback={playback} track={live ? null : preview.track}
          centralView={central} withoutData={live} selected={selected} onSelect={setSelected}
        />
      </div>

      {!live && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line py-2 xl:flex-nowrap">
          <p className="text-sm whitespace-nowrap text-soft">Simulated outage, <span className="text-ink">{preset.name}</span></p>
          <Transport playback={preview} names={names} speed={speed} onSpeed={value => { preview.setSpeed(value); setSpeed(value) }} />
          <Segments label="Viewed from" value={perspective} onChange={setPerspective} options={[{ value: 'branches', label: 'Inside branches' }, { value: 'central', label: 'Central server view' }]} />
        </div>
      )}

      {!live && <ReadinessPanel />}

      <table className="ledger mb-4" aria-label="Branch status">
        <thead>
          <tr>
            <th scope="col">Branch</th><th scope="col" className="text-left!">State</th><th scope="col" className="hidden sm:table-cell">Allocated</th>
            <th scope="col">Available</th><th scope="col" className="hidden sm:table-cell">Confirmed</th><th scope="col" className="hidden sm:table-cell">Waitlisted</th>
            <th scope="col">Last contact</th>
          </tr>
        </thead>
        <tbody>
          {branches.map(branch => (
            <LedgerRow
              key={branch.id} branch={branch} playback={playback} fallback={frames[branch.id]!} central={central}
              selected={selected === branch.id} onSelect={() => setSelected(selected === branch.id ? null : branch.id)}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
