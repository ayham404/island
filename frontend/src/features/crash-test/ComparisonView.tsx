import { lazy, Suspense, useState } from 'react'
import {
  formatChange, formatCount, formatJod, formatJodChange, formatPercent, formatPoints, missing, plural,
} from '../../utils/format'
import { CountTo } from './CountTo'
import { branchNames } from './narrate'
import { OutcomeStrip } from './OutcomeStrip'
import { ReadinessPanel } from './ReadinessPanel'
import type { PlanKey, RunResult } from './session'

const BranchCurves = lazy(() => import('./BranchCurves'))

type Judgement = 'better' | 'worse' | 'same'

function judge(change: number, higherIsBetter: boolean): Judgement {
  return change === 0 ? 'same' : (change > 0) === higherIsBetter ? 'better' : 'worse'
}

const judgementColor: Readonly<Record<Judgement, string>> = {
  better: 'text-accent', worse: 'text-critical', same: 'text-soft',
}

const planColumns = 'grid gap-x-8 md:grid-cols-[minmax(14rem,25%)_1fr]'

function PlanRow({ result, plan, focus, onFocus }: {
  result: RunResult; plan: PlanKey; focus: number | null; onFocus: (request: number | null) => void
}) {
  const { comparison, tracks, input } = result
  const { baseline, outcome } = comparison
  const { fulfillmentPercent, allocation } = comparison[plan]
  const names = branchNames(input)
  const recommended = plan === 'recommended'
  // Results such as 66.67% need a smaller size to stay clear of the strip.
  const long = [comparison.baseline, comparison.recommended].some(item => !Number.isInteger(item.fulfillmentPercent ?? 0))
  const size = long
    ? 'text-[clamp(2.75rem,4.3vw,4.5rem)] in-data-presenting:text-[clamp(3.25rem,5.4vw,6.5rem)]!'
    : 'text-[clamp(3.5rem,6.3vw,6.5rem)] in-data-presenting:text-[clamp(4rem,8vw,10rem)]!'
  const color = !recommended ? 'text-soft' : outcome === 'worse' ? 'text-critical' : outcome === 'improved' ? 'text-accent' : 'text-ink'
  return (
    <section aria-label={recommended ? 'Recommended plan' : 'Current plan'} className={`${planColumns} items-end gap-y-3`}>
      <div>
        <h3 className="text-soft in-data-presenting:text-xl">{recommended ? 'Recommended plan' : 'Current plan'}</h3>
        <p className={`figure-value tracking-[-0.045em] ${size} ${color}`} data-testid={`fulfillment-${plan}`}>
          {fulfillmentPercent === null ? missing : recommended && baseline.fulfillmentPercent !== null
            ? <CountTo from={baseline.fulfillmentPercent} to={fulfillmentPercent} delayMs={700} format={formatPercent} />
            : formatPercent(fulfillmentPercent)}
        </p>
      </div>
      <div className="min-w-0 pb-1">
        <p className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft in-data-presenting:text-lg">
          {[...names].map(([id, name]) => <span key={id}>{name} <b className="font-semibold text-ink tabular-nums">{formatCount(allocation[id]!)}</b></span>)}
        </p>
        <div className="h-14 in-data-presenting:h-20">
          <OutcomeStrip track={tracks[plan]} delayMs={recommended ? 700 : 0} focus={focus} onFocus={onFocus} />
        </div>
      </div>
    </section>
  )
}

/** The fate of one request under both plans, from the engine's event tracks. */
function RequestReadout({ result, request }: { result: RunResult; request: number | null }) {
  const { comparison, tracks, input } = result
  if (request === null) {
    return (
      <span className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="flex items-center gap-2"><i className="h-4 w-1.5 bg-accent" />Confirmed</span>
        <span className="flex items-center gap-2"><i className="mt-2 h-2 w-1.5 bg-critical" />Waitlisted</span>
        <span className="hidden sm:inline">Each mark is a request, in arrival order</span>
      </span>
    )
  }
  const { branchId, minute } = comparison.requests[request]!
  const fate = (plan: PlanKey) => {
    const { requestIndex, requestConfirmed } = tracks[plan].branches[branchId]!
    return requestConfirmed[requestIndex.indexOf(request)] ? 'confirmed' : 'waitlisted'
  }
  return <span className="text-ink">Request {formatCount(request + 1)}, {branchNames(input).get(branchId)}, minute {minute}: {fate('baseline')} now, {fate('recommended')} with the recommendation</span>
}

export function ComparisonView({ result }: { result: RunResult }) {
  const [focus, setFocus] = useState<number | null>(null)
  const [charted, setCharted] = useState(false)
  const { comparison, input } = result
  const { baseline, recommended, difference } = comparison
  const names = branchNames(input)

  if (baseline.requests === 0) {
    return (
      <div className="grid flex-1 place-content-center justify-items-center gap-3 py-16 text-center">
        <p className="figure-value text-6xl text-soft" data-testid="fulfillment-baseline">No demand</p>
        <p className="mt-2 max-w-md text-lg text-soft">Both plans finished with {formatCount(baseline.unused)} unused rights. Fulfillment needs at least one request.</p>
      </div>
    )
  }

  const priced = (input.bookingValueMinor ?? 0) > 0
  const rows: readonly { label: string; before: string; after: string; change: string; judgement: Judgement }[] = [
    { label: 'Fulfillment', before: formatPercent(baseline.fulfillmentPercent), after: formatPercent(recommended.fulfillmentPercent), change: formatPoints(difference.fulfillmentPoints), judgement: judge(difference.completed, true) },
    { label: 'Confirmed bookings', before: formatCount(baseline.completed), after: formatCount(recommended.completed), change: formatChange(difference.completed), judgement: judge(difference.completed, true) },
    { label: 'Waitlisted requests', before: formatCount(baseline.waitlisted), after: formatCount(recommended.waitlisted), change: formatChange(difference.waitlisted), judgement: judge(difference.waitlisted, false) },
    { label: 'Stranded rights', before: formatCount(baseline.stranded), after: formatCount(recommended.stranded), change: formatChange(difference.stranded), judgement: judge(difference.stranded, false) },
    ...(priced ? [{ label: 'Estimated value', before: formatJod(baseline.processedValueMinor), after: formatJod(recommended.processedValueMinor), change: formatJodChange(difference.processedValueMinor), judgement: judge(difference.processedValueMinor, true) }] : []),
  ]

  return (
    <div className="comparison flex flex-1 flex-col gap-7 py-5 in-data-presenting:justify-evenly">
      <div className="grid gap-7">
        <PlanRow result={result} plan="baseline" focus={focus} onFocus={setFocus} />
        <PlanRow result={result} plan="recommended" focus={focus} onFocus={setFocus} />
        <div className={planColumns}>
          <div className="flex min-h-6 flex-wrap justify-between gap-x-6 text-sm text-soft md:col-start-2 in-data-presenting:text-base">
            <RequestReadout result={result} request={focus} />
            <span className="hidden lg:inline">{plural(input.durationMinutes, 'minute')}</span>
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line pt-5 sm:grid-cols-3 lg:flex lg:justify-between" aria-label="Strategy comparison">
        {rows.map(({ label, before, after, change, judgement }) => (
          <div key={label}>
            <dt className="text-sm text-soft in-data-presenting:text-lg">{label}</dt>
            <dd className="mt-1.5 in-data-presenting:mt-3">
              <span className={`figure-value block text-xl in-data-presenting:text-[2.25rem] ${judgementColor[judgement]}`}>{change}</span>
              <span className="mt-1.5 block text-sm text-soft tabular-nums in-data-presenting:text-lg">{before} → {after}</span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto border-t border-line pt-3 in-data-presenting:hidden">
        <table className="ledger" aria-label="Branch comparison">
          <thead>
            <tr>{['Branch', 'Rights', 'Requests', 'Confirmed', 'Waitlisted', 'Unused', 'Ran out'].map(label => <th key={label} scope="col">{label}</th>)}</tr>
          </thead>
          <tbody>
            {[...names].map(([id, name]) => {
              const before = baseline.byBranch[id]!
              const after = recommended.byBranch[id]!
              const ranOut = [before, after].map(branch => branch.exhaustionMinute === null ? missing : `min ${branch.exhaustionMinute}`)
              return (
                <tr key={id}>
                  <th scope="row">{name}</th>
                  <td>{before.initialAllocation} → {after.initialAllocation}</td>
                  <td>{before.requests}</td>
                  <td>{before.completed} → {after.completed}</td>
                  <td>{before.waitlisted} → {after.waitlisted}</td>
                  <td>{before.unused} → {after.unused}</td>
                  <td>{ranOut[0] === ranOut[1] ? ranOut[0] : ranOut.join(' → ')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ReadinessPanel input={input} />
      <details className="border-t border-line pt-3 in-data-presenting:hidden" onToggle={event => setCharted(event.currentTarget.open)}>
        <summary className="min-h-8 font-semibold">Rights left over time</summary>
        {charted && <div className="mt-3"><Suspense fallback={<p className="text-soft">Loading chart…</p>}><BranchCurves result={result} /></Suspense></div>}
      </details>
    </div>
  )
}
