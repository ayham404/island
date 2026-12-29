import { useState } from 'react'
import { Segments } from '../../components/ui/Segments'
import { formatCount, plural } from '../../utils/format'
import { branchNames } from '../crash-test/narrate'
import { readinessInput } from './scenarios'
import { compareReadiness } from './source'
import { strategyKeys, strategyLabels, type StrategyComparison, type StrategyKey, type StrategyResult } from './types'

const round = (value: number | null) => Math.round(value ?? 0)

/** Customers each branch turns away in one scenario, largest first. */
function shortfalls({ allocation }: StrategyResult, demand: Readonly<Record<string, number>>) {
  return Object.entries(demand)
    .map(([id, requests]) => ({ id, short: Math.max(0, requests - allocation[id]!) }))
    .filter(({ short }) => short > 0).sort((a, b) => b.short - a.short)
}

function advice(comparison: StrategyComparison, chosen: StrategyKey): string {
  const { robust, forecast } = comparison
  const now = comparison[chosen]
  const [expected, sure] = [round(forecast.scenarios[0]!.fulfillment), round(robust.scenarios[0]!.fulfillment)]
  if (chosen === 'robust') {
    return `No tested plan does better on its worst day. The price: ${plural(expected - sure, 'fewer booking', 'fewer bookings')} than the forecast plan when the forecast is right.`
  }
  return round(robust.worstCase) > round(now.worstCase)
    ? `The robust plan would lift the worst day from ${round(now.worstCase)} to ${round(robust.worstCase)}.`
    : 'No tested plan does better on its worst day.'
}

export function ReadinessPanel() {
  const [chosen, setChosen] = useState<StrategyKey>('equal')
  const comparison = compareReadiness()
  const names = branchNames(readinessInput)
  const plan = comparison[chosen]
  const worst = plan.scenarios.reduce((low, row) => (row.fulfillment ?? 0) < (low.fulfillment ?? 0) ? row : low)
  const weakest = shortfalls(plan, worst.demand)[0]
  return (
    <section aria-label="Outage readiness" className="readiness">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
        <h3 className="display text-2xl">Outage readiness</h3>
        <Segments label="Plan" value={chosen} onChange={setChosen} options={strategyKeys.map(value => ({ value, label: strategyLabels[value] }))} />
        <p className="provenance text-sm">Simulated, {plural(plan.scenarios.length, 'demand pattern')} tested</p>
      </div>
      <div className="readiness-body">
        <div>
          <p className="readiness-score" data-testid="readiness-score"><b>{round(plan.score)}</b> / 100</p>
          <p className="mt-2 text-soft">Average customers served per 100</p>
          <p className="mt-2 text-sm text-soft tabular-nums">{[...names].map(([id, name]) => `${name} ${formatCount(plan.allocation[id]!)}`).join(' · ')}</p>
        </div>
        <ul className="grid content-start gap-4">
          {plan.scenarios.map(row => {
            const short = shortfalls(plan, row.demand)
            return (
              <li key={row.name}>
                <p className="flex items-baseline justify-between gap-4"><span>{row.name}</span><b className="figure-value text-2xl">{round(row.fulfillment)}</b></p>
                <div className="readiness-bar" aria-hidden="true"><i style={{ width: `${row.fulfillment ?? 0}%` }} /></div>
                <p className="mt-1.5 text-sm text-soft">{short.length === 0 ? 'Every request served' : short.map(({ id, short: count }) => `${formatCount(count)} waiting in ${names.get(id) ?? id}`).join(', ')}</p>
              </li>
            )
          })}
        </ul>
        <dl className="grid content-start gap-4">
          <div><dt className="text-sm text-soft">Worst day</dt><dd className="mt-0.5 text-lg"><b className="font-semibold">{round(plan.worstCase)} of 100 served</b>, {worst.name.toLowerCase().replace('aqaba', 'Aqaba')}</dd></div>
          <div><dt className="text-sm text-soft">Most vulnerable branch</dt><dd className="mt-0.5 text-lg font-semibold">{weakest ? names.get(weakest.id) ?? weakest.id : 'None'}</dd></div>
          <div><dt className="text-sm text-soft">What to improve</dt><dd className="mt-0.5">{advice(comparison, chosen)}</dd></div>
        </dl>
      </div>
    </section>
  )
}
