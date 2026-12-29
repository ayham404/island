import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { counterfactual } from '../../services/blackBox'
import { operatorService } from '../../services/operator'
import { recommend } from '../../simulation'
import type { Counterfactual } from '../../types/experience'
import { formatClock } from '../connectivity/connectivity'

export function RecordedDemand({ dataset }: { dataset: string }) {
  const [replay, setReplay] = useState<{ result: Counterfactual; asOf: string; plan: string; duplicates: number } | null>(null)
  const [error, setError] = useState('')
  async function run() {
    setError('')
    setReplay(null)
    try {
      const report = await operatorService.recovery(dataset)
      const capacity = report.terminals.reduce((sum, row) => sum + row.confirmed + row.allocated, 0)
      const equal = recommend({ capacity, hourlyDemand: Object.fromEntries(report.terminals.map(row => [row.terminalId, 1])) })
      setReplay({
        result: counterfactual(report, equal), asOf: report.asOf, duplicates: report.duplicate,
        plan: Object.entries(equal).map(([id, count]) => `${id} ${count}`).join(' · '),
      })
    } catch {
      setError('Replay needs synchronized, interchangeable requests from all terminals and a reachable server.')
    }
  }
  return (
    <section className="mb-4 flex flex-wrap items-center gap-3">
      <Button onClick={run}>Replay recorded demand with equal allocation</Button>
      {error && <p role="alert">{error}</p>}
      {replay && <p>
        Recorded at {formatClock(new Date(replay.asOf))} · {replay.result.historical.confirmed} of {replay.result.historical.requests} confirmed.
        {' '}{replay.result.historical.unused} unused, {replay.result.historical.stranded} stranded, {replay.duplicates} duplicate deliveries reconciled.
        {' '}Simulation · {replay.plan} · {replay.result.alternative.confirmed} confirmed, {replay.result.alternative.stranded} stranded.
      </p>}
    </section>
  )
}
