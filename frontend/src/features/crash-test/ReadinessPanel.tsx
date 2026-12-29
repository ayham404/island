import { useState } from 'react'
import { forecastRequests, scenarioPresets, type SimulationInput } from '../../simulation'
import { compareAllocations } from '../../simulation/strategies'
import { formatPercent } from '../../utils/format'
import { branchNames } from './narrate'

function Results({ input }: { input: SimulationInput }) {
  const names = branchNames(input)
  const holdout = scenarioPresets.wrongPrediction
  const demand = holdout.input.observedRequests
  const scenarios = [{ name: 'This run', demand: input.observedRequests }]
  function add(name: string, demand: Readonly<Record<string, number>>) {
    if (!scenarios.some(row => [...names.keys()].every(id => row.demand[id] === demand[id]))) {
      scenarios.push({ name, demand })
    }
  }
  add('Forecast', forecastRequests(input, input.durationMinutes))
  if (input.durationMinutes === 60 && names.size === 3 && [...names.keys()].every(id => Object.hasOwn(demand, id))) {
    add(holdout.name, demand)
  }
  const comparison = compareAllocations({ ...input, scenarios, reserve: input.capacity - Object.values(input.currentAllocation).reduce((sum, n) => sum + n, 0) })
  return (
    <div className="overflow-x-auto">
      <p className="my-3 text-soft">Mean fulfillment across scenarios with requests. Each scenario counts equally.</p>
      <table className="ledger" aria-label="Outage Readiness Score">
        <thead><tr>
          <th>Plan</th>{[...names.values()].map(name => <th key={name}>{name}</th>)}
          {scenarios.map(row => <th key={row.name}>{row.name}</th>)}<th>Score</th><th>Worst case</th>
        </tr></thead>
        <tbody>
          {(['equal', 'forecast', 'robust'] as const).map(key => {
            const plan = comparison[key]
            return <tr key={key}>
              <th className="capitalize">{key}</th>
              {[...names.keys()].map(id => <td key={id}>{plan.allocation[id]}</td>)}
              {plan.scenarios.map(row => <td key={row.name}>{formatPercent(row.fulfillment)}</td>)}
              <td>{formatPercent(plan.score)}</td><td>{formatPercent(plan.worstCase)}</td>
            </tr>
          })}
        </tbody>
      </table>
      <p className="mt-3">{comparison.recommendation}</p>
      <p className="text-soft">{comparison.robust.explanation}</p>
    </div>
  )
}

export function ReadinessPanel({ input }: { input: SimulationInput }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="border-t border-line pt-3 in-data-presenting:hidden" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="min-h-8 font-semibold">Outage Readiness Score</summary>
      {open && <Results input={input} />}
    </details>
  )
}
