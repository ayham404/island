import type { CommandCenter, TerminalReport } from '../../types/domain'
import type { PlanResult, SimulationInput } from '../../simulation'
import { joinNames, plural } from '../../utils/format'
import { restingFrame, type BranchFrame, type LinkState } from '../playback/track'
import type { Narration } from '../crash-test/narrate'

/** A stale terminal is unreachable from the server. Its local activity is unknown there. */
export function linkFromReport({ freshness, pending }: Pick<TerminalReport, 'freshness' | 'pending'>): LinkState {
  if (freshness === 'unknown') return 'unknown'
  if (freshness === 'stale') return 'isolated'
  return pending !== null && pending > 0 ? 'synchronizing' : 'connected'
}

/**
 * Adapter for GET /datasets/{datasetId}/command-center. The stage renders these
 * frames directly, so connecting the live endpoint needs no visual changes.
 * Use them without playback, because the snapshot already holds the server's view.
 * `allocated` excludes accepted confirmations, as defined in the API contract.
 */
export function framesFromSnapshot(snapshot: Pick<CommandCenter, 'terminals'>): Readonly<Record<string, BranchFrame>> {
  return Object.fromEntries(snapshot.terminals.map(report => {
    const link = linkFromReport(report)
    const exhausted = report.allocated === 0 && report.confirmed > 0
    return [report.terminalId, {
      link, status: link === 'isolated' ? 'stale' : link === 'connected' && exhausted ? 'exhausted' : link,
      allocation: report.allocated + report.confirmed, remaining: report.allocated,
      confirmed: report.confirmed, waitlisted: report.waitlisted,
    }]
  }))
}

export function framesWithoutData(ids: readonly string[]): Readonly<Record<string, BranchFrame>> {
  return Object.fromEntries(ids.map(id => [id, restingFrame(0, 'unknown')]))
}

/** The first thing an owner should know about the current plan, read from one engine run. */
export function describeRisk(input: SimulationInput, plan: PlanResult): Narration {
  const branches = (input.branches ?? []).map(branch => ({ ...branch, ...plan.byBranch[branch.id]! }))
  const first = branches
    .filter(branch => branch.waitlisted > 0 && branch.exhaustionMinute !== null)
    .sort((a, b) => a.exhaustionMinute! - b.exhaustionMinute!)[0]
  if (!first) {
    return {
      headline: 'This plan would cover the whole outage.',
      detail: `${plural(plan.unused, 'right')} would remain after ${plural(input.durationMinutes, 'minute')}.`,
    }
  }
  const spare = branches.filter(branch => branch.unused > 0).map(branch => branch.name)
  return {
    headline: `If the connection dropped now, ${first.name} would sell out in ${plural(first.exhaustionMinute!, 'minute')}.`,
    detail: plan.stranded > 0
      ? `${plural(plan.waitlisted, 'request')} would wait while ${joinNames(spare)} hold ${plural(plan.unused, 'unused right')}.`
      : `${plural(plan.waitlisted, 'request')} would join the waitlist.`,
  }
}
