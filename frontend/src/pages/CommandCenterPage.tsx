import { ArrowRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { RouteLink } from '../app/RouteLink'
import type { BranchBounds } from '../components/network/layout'
import { NetworkStage } from '../components/network/NetworkStage'
import type { ServerView, StageBranch } from '../components/network/stage-context'
import { StatusGlyph, statusLabels } from '../components/network/StatusGlyph'
import { Transport } from '../components/playback/Transport'
import { Segments } from '../components/ui/Segments'
import { describeRisk, framesFromSnapshot, framesWithoutData } from '../features/command-center/network'
import { useOperator } from '../features/command-center/useOperator'
import { RecordedDemand } from '../features/command-center/RecordedDemand'
import type { LiveTerminal } from '../types/experience'
import { Button } from '../components/ui/Button'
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
  readonly report: LiveTerminal | undefined
  readonly stale: boolean
}

function LedgerRow({ branch, playback, fallback, central, selected, onSelect, report, stale }: LedgerRowProps) {
  const local = useBranchFrame(playback, branch.id, fallback)
  const isolated = local.link === 'isolated'
  const frame = central ? serverFrame(local) : local
  const minute = usePlaybackValue(playback, source => source.getFrame().minute, 0)
  const withoutData = playback === null && !report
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
      {report && <>
        <td>{stale || report.pending === null ? 'Unknown' : formatCount(report.pending)}</td>
        <td>{report.lastSynchronizedAt ? formatClock(new Date(report.lastSynchronizedAt)) : 'Unknown'}</td>
        <td>{report.recoveryRequestedAt ? 'Review required' : !report.activatedAt ? 'Inactive' : stale || report.freshness !== 'current' || report.pending === null ? 'Unknown' : report.pending ? 'Pending' : 'Up to date'}</td>
      </>}
      <td className="whitespace-nowrap">{report
        ? report.lastSeenAt ? formatClock(new Date(report.lastSeenAt)) : 'Unknown'
        : withoutData ? missing : isolated ? 'Minute 0' : playback?.getFrame().progress ? `Minute ${minute}` : 'Now'}</td>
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
  const [dataset, setDataset] = useState('branches')
  const operator = useOperator(live, dataset)
  const { snapshot } = operator
  const stale = Boolean(operator.error)
  const rows = snapshot ? snapshot.terminals.map(row => ({
    id: row.terminalId, name: names.get(row.branchId) ?? row.branchId,
  })) : branches
  const playback = live ? null : preview
  const central = !live && perspective === 'central'
  const frames = useMemo(() => snapshot ? framesFromSnapshot({
    terminals: snapshot.terminals.map(row => stale ? { ...row, freshness: 'stale', pending: null } : row),
  }) : live ? emptyFrames
    : Object.fromEntries(branchIds.map(id => [id, restingFrame(plan.allocation[id]!)])), [live, plan, snapshot, stale])
  const bounds = useMemo<readonly BranchBounds[]>(() => snapshot ? snapshot.terminals.map(row => ({
    id: row.terminalId, plans: [{ rights: row.allocated + row.confirmed, waiting: row.waitlisted }],
  })) : branchIds.map(id => ({
    id, plans: [{ rights: plan.allocation[id]!, waiting: plan.byBranch[id]!.waitlisted }],
  })), [plan, snapshot])
  const server: ServerView = !live ? previewServer : {
    link: status === 'online' ? 'connected' : 'unknown', title: 'Central server',
    status: status === 'online' ? 'Connected' : status === 'checking' ? 'Checking…'
      : lastContact ? `Last contact ${formatClock(lastContact)}` : 'Unavailable',
  }
  const { headline, detail } = snapshot ? {
    headline: `${snapshot.confirmed} confirmed · ${snapshot.waitlisted} waitlisted`,
    detail: `Last known at ${formatClock(new Date(snapshot.asOf))} · ${snapshot.capacity} total · ${snapshot.allocated} unused assigned · ${snapshot.available} centrally available`,
  } : live ? {
    headline: 'Live branch data is not connected yet.',
    detail: 'Sign in with the operator code to see the central ledger.',
  } : describeRisk(input, plan)

  return (
    <div className="flex flex-1 flex-col px-4 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4 pt-5 pb-3">
        <div className="max-w-3xl min-w-0 flex-1 basis-80">
          <h2 className="display text-3xl md:text-4xl">{headline}</h2>
          <p className="mt-1.5 text-soft">{detail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segments label="Data source" value={source} onChange={value => { setSource(value); setSelected(null) }} options={[{ value: 'preview', label: 'Simulation preview' }, { value: 'live', label: 'Live' }]} />
          <RouteLink to="/crash-test" className="button" data-kind="primary">Open Crash Test<ArrowRight aria-hidden="true" /></RouteLink>
        </div>
      </div>

      {live && <div className="flex flex-wrap items-center gap-3 py-2">
        {operator.authenticated ? <>
          <label>Dataset <select className="field w-auto!" value={dataset} onChange={event => {
            setDataset(event.target.value)
            setSelected(null)
          }}>
            <option value="branches">Three branches</option>
            <option value="two-terminals">Two terminals</option>
            <option value="last-seat">IS-101 · Last Seat</option>
          </select></label>
          <Button onClick={operator.refresh}>Refresh</Button>
          <Button onClick={operator.signOut}>Sign out</Button>
        </> : <form className="flex flex-wrap gap-2" onSubmit={event => {
          event.preventDefault()
          const form = event.currentTarget
          const code = new FormData(form).get('code')
          form.reset()
          if (typeof code === 'string') void operator.signIn(code)
        }}>
          <input className="field w-auto!" name="code" aria-label="Operator code" type="password" autoComplete="off" required />
          <Button type="submit">Sign in</Button>
        </form>}
        {operator.error && <span className="text-soft">{operator.error}</span>}
      </div>}
      <div className="flex min-h-[clamp(20rem,54vh,42rem)] flex-1 flex-col pt-2">
        <NetworkStage
          label={live ? 'Live network' : 'Simulated network'} bounds={bounds} branches={rows} frames={frames} server={server}
          mode={live ? 'ready' : 'running'} playback={playback} track={live ? null : preview.track}
          centralView={central} withoutData={live && !snapshot} selected={selected} onSelect={setSelected}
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

      <div className="overflow-x-auto"><table className="ledger mb-4" aria-label="Branch status">
        <thead>
          <tr>
            <th scope="col">Branch</th><th scope="col" className="text-left!">State</th><th scope="col" className="hidden sm:table-cell">Allocated</th>
            <th scope="col">Available</th><th scope="col" className="hidden sm:table-cell">Confirmed</th><th scope="col" className="hidden sm:table-cell">Waitlisted</th>
            {snapshot && <><th scope="col">Pending</th><th scope="col">Last sync</th><th scope="col">Recovery</th></>}
            <th scope="col">Last contact</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(branch => (
            <LedgerRow
              key={branch.id} branch={branch} playback={playback} fallback={frames[branch.id]!} central={central}
              report={snapshot?.terminals.find(row => row.terminalId === branch.id)} stale={stale}
              selected={selected === branch.id} onSelect={() => setSelected(selected === branch.id ? null : branch.id)}
            />
          ))}
        </tbody>
      </table></div>
      {snapshot && !stale && dataset !== 'last-seat' && <RecordedDemand key={snapshot.businessEventId} dataset={dataset} />}
    </div>
  )
}
