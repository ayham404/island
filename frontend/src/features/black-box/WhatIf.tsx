import { useMemo, useState } from 'react'
import { Segments } from '../../components/ui/Segments'
import { simulationService } from '../../services/simulation'
import type { Allocation, PlanResult, SimulationInput } from '../../simulation'
import { formatChange, formatCount, plural } from '../../utils/format'
import { branchNames } from '../crash-test/narrate'
import { OutcomeStrip } from '../crash-test/OutcomeStrip'
import { compileTrack } from '../playback/track'
import { readinessInput } from '../readiness/scenarios'
import { compareReadiness } from '../readiness/source'

interface Alternative {
  readonly label: string
  readonly allocation: Allocation
}

function alternativesFor(input: SimulationInput): readonly Alternative[] {
  const { capacity, hourlyDemand, durationMinutes, currentAllocation } = input
  const { recommended } = simulationService.recommendAllocation({ capacity, hourlyDemand, forecastMinutes: durationMinutes }, currentAllocation)
  const { robust } = compareReadiness()
  // The robust plan was tested for one network and one forecast. Offer it only there.
  const same = capacity === readinessInput.capacity && Object.entries(readinessInput.hourlyDemand).every(([id, demand]) => hourlyDemand[id] === demand)
  return [{ label: 'Follow the forecast', allocation: recommended }, ...(same ? [{ label: 'Robust plan', allocation: robust.allocation }] : [])]
}

function Row({ input, plan, title, planName, simulated = false }: { input: SimulationInput; plan: PlanResult; title: string; planName?: string; simulated?: boolean }) {
  const track = useMemo(() => compileTrack(plan, input.durationMinutes), [plan, input.durationMinutes])
  const names = branchNames(input)
  return (
    <section aria-label={title} className="what-if" data-simulated={simulated || undefined}>
      <div>
        <h4 className="display text-xl">{title}</h4>
        <p className="mt-1 text-sm text-soft tabular-nums">{planName && <b className="block font-semibold text-ink">{planName}</b>}{[...names].map(([id, name]) => `${name} ${formatCount(plan.allocation[id]!)}`).join(' · ')}</p>
      </div>
      <div className="h-12"><OutcomeStrip track={track} delayMs={0} focus={null} onFocus={() => {}} /></div>
      <p className="what-if-count"><b>{formatCount(plan.completed)}</b> served <b data-tone={plan.waitlisted > 0 ? 'waiting' : undefined}>{formatCount(plan.waitlisted)}</b> waiting</p>
    </section>
  )
}

/** The recorded outcome next to one that never happened. Frame, label and wording keep them apart. */
export function WhatIf({ input, plan }: { input: SimulationInput; plan: PlanResult }) {
  const [index, setIndex] = useState(0)
  const alternatives = useMemo(() => alternativesFor(input), [input])
  const chosen = alternatives[index] ?? alternatives[0]!
  const alternative = useMemo(() => simulationService.simulate(input, chosen.allocation), [input, chosen])
  const change = alternative.completed - plan.completed
  if (plan.requests === 0) return null
  return (
    <section aria-label="What if we had prepared differently?" className="grid gap-4 border-t border-line pt-6">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <h3 className="display text-2xl">What if we had prepared differently?</h3>
        {alternatives.length > 1 && <Segments label="Alternative plan" value={index} onChange={setIndex} options={alternatives.map(({ label }, value) => ({ value, label }))} />}
      </div>
      <Row input={input} plan={plan} title="What the recording shows" />
      <Row input={input} plan={alternative} title="Simulated alternative" planName={chosen.label} simulated />
      <p className="text-soft">
        {change === 0 ? 'The same number of customers would have been served.'
          : change > 0 ? <><b className="font-semibold text-accent">{formatChange(change)}</b> {change === 1 ? 'customer' : 'customers'} served with the same capacity.</>
            : <><b className="font-semibold text-critical">{formatChange(change)}</b>. This plan would have served {plural(-change, 'fewer customer', 'fewer customers')}.</>}
        {' '}Both rows use the same {plural(plan.requests, 'request')} in the same order. The alternative did not happen.
      </p>
    </section>
  )
}
