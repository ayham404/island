import { forecastRequests, type PlanResult, type ScenarioComparison, type SimulationInput } from '../../simulation'
import { formatCount, formatPercent, joinNames, plural } from '../../utils/format'
import type { Track } from '../playback/track'
import type { RunResult } from './session'

export interface Narration {
  readonly headline: string
  readonly detail: string
}

type Names = ReadonlyMap<string, string>

export function branchNames(input: SimulationInput): Names {
  return new Map((input.branches ?? []).map(({ id, name }) => [id, name]))
}

function named(names: Names, ids: readonly string[]): string {
  return joinNames(ids.map(id => names.get(id) ?? id))
}

/** Branches in the order the operator configured them. */
function pick(names: Names, plan: PlanResult, test: (branch: PlanResult['byBranch'][string]) => boolean): string[] {
  return [...names.keys()].filter(id => test(plan.byBranch[id]!))
}

export function narrateReady(input: SimulationInput): Narration {
  return {
    headline: 'What happens if the connection drops right now?',
    detail: `${plural(input.capacity, 'booking right')} shared by ${plural(Object.keys(input.currentAllocation).length, 'location')}.`,
  }
}

export function narrateRunning(input: SimulationInput, track: Track, cursor: number, replay: boolean): Narration {
  const names = branchNames(input)
  if (cursor < track.outageStart) {
    return { headline: 'All branches connected.', detail: 'The central server coordinates every booking.' }
  }
  const exhausted = [...names.keys()].filter(id => track.branches[id]!.exhaustedAt <= cursor)
  if (exhausted.length > 0) {
    const verb = exhausted.length === 1 ? 'has' : 'have'
    return {
      headline: `${named(names, exhausted)} ${verb} no rights left.`,
      detail: 'New requests there join the waitlist.',
    }
  }
  return replay
    ? { headline: 'Same requests, new allocation.', detail: 'Every request arrives in the same order as before.' }
    : { headline: 'Connection lost. Each branch is now an island.', detail: 'Branches keep booking from the rights they already hold.' }
}

export function narrateResult(input: SimulationInput, plan: PlanResult): Narration {
  const names = branchNames(input)
  if (plan.requests === 0) {
    return { headline: 'No requests arrived.', detail: 'Fulfillment is unavailable without demand.' }
  }
  if (plan.waitlisted === 0) {
    return {
      headline: `All ${plural(plan.requests, 'request')} confirmed.`,
      detail: plan.unused === 0 ? 'Every right was used.' : `${plural(plan.unused, 'right')} left over.`,
    }
  }
  const short = pick(names, plan, branch => branch.waitlisted > 0)
  const spare = pick(names, plan, branch => branch.unused > 0)
  const overflow = plan.requests - plan.capacity
  const limit = overflow > 0 ? ` Demand exceeded total capacity by ${formatCount(overflow)}.` : ''
  if (plan.stranded === 0) {
    return {
      headline: `Every allocated right was used, and ${plural(plan.waitlisted, 'request')} still waited.`,
      detail: limit.trim() || `${plural(plan.reserve, 'right')} stayed in the central reserve.`,
    }
  }
  const minute = short.length === 1 ? plan.byBranch[short[0]!]!.exhaustionMinute : null
  return {
    headline: `${named(names, short)} ran out${minute === null ? '' : ` at minute ${minute}`} while ${plural(plan.stranded, 'right')} sat idle elsewhere.`,
    detail: `${plural(plan.waitlisted, 'request')} waited. ${named(names, spare)} could not share their spare rights.${limit}`,
  }
}

export function narrateProposal({ input, comparison }: RunResult): Narration {
  const names = branchNames(input)
  const { difference, weights } = comparison.recommendation
  const gaining = [...names.keys()].filter(id => difference[id]! > 0)
  const moved = gaining.reduce((sum, id) => sum + difference[id]!, 0)
  if (moved === 0) {
    return { headline: 'The forecast supports the current split.', detail: 'No rights need to move.' }
  }
  const shares = [...names].map(([id, name]) => `${name} ${formatPercent(Math.round(weights[id]! * 100))}`)
  return {
    headline: `Before the next outage, move ${plural(moved, 'right')} to ${named(names, gaining)}.`,
    detail: `Proposed plan from forecast demand: ${shares.join(', ')}.`,
  }
}

/** Branch where actual demand exceeded the forecast the most. */
export function largestMiss(input: SimulationInput) {
  const { capacity, hourlyDemand, durationMinutes, observedRequests } = input
  const expected = forecastRequests({ capacity, hourlyDemand }, durationMinutes)
  return Object.keys(expected)
    .map(id => ({ id, expected: expected[id]!, observed: observedRequests[id]! }))
    .sort((a, b) => (b.observed - b.expected) - (a.observed - a.expected))[0]!
}

export function narrateComparison({ input, comparison }: { input: SimulationInput; comparison: ScenarioComparison }): Narration {
  const { outcome, difference, baseline, recommended } = comparison
  const names = branchNames(input)
  if (baseline.requests === 0) {
    return { headline: 'No demand, so there is nothing to compare.', detail: 'Add actual requests to test this plan.' }
  }
  const same = `The same ${plural(baseline.requests, 'request')} in the same order.`
  const limited = baseline.requests > recommended.allocated
    ? ` Demand exceeds the ${plural(recommended.allocated, 'allocated right')}, so some requests must wait.` : ''
  if (outcome === 'improved') {
    return {
      headline: `${plural(difference.completed, 'more booking')} from the same capacity.`,
      detail: `${same} Only the allocation changed.${limited}`,
    }
  }
  if (outcome === 'worse') {
    const miss = largestMiss(input)
    const cause = miss.observed > miss.expected
      ? `${names.get(miss.id) ?? miss.id} was forecast ${plural(miss.expected, 'request')} and received ${formatCount(miss.observed)}.`
      : same
    return { headline: `The recommendation cost ${plural(-difference.completed, 'booking')}.`, detail: `${cause} A plan is only as good as its forecast.` }
  }
  return { headline: 'Both allocations confirm the same number.', detail: `${same}${limited}` }
}
