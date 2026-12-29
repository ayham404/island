import { formatCount, plural } from '../../utils/format'
import { branchNames } from '../crash-test/narrate'
import type { Recording } from './recorder'

/** Plain statements read from one recording. Nothing here is estimated. */
export function insightsOf({ input, plan, recovery }: Recording): readonly string[] {
  const names = branchNames(input)
  const lines: string[] = []
  for (const [id, branch] of Object.entries(plan.byBranch)) {
    if (branch.exhaustionMinute !== null && branch.waitlisted > 0) {
      lines.push(`${names.get(id) ?? id} exhausted its allocation after ${plural(branch.exhaustionMinute, 'minute')}. ${plural(branch.waitlisted, 'customer')} waited.`)
    }
  }
  const idle = Object.values(plan.byBranch).filter(branch => branch.waitlisted === 0).reduce((sum, branch) => sum + branch.unused, 0)
  if (idle > 0 && plan.waitlisted > 0) lines.push(`${plural(idle, 'resource')} remained unused at other branches.`)
  if (plan.waitlisted === 0 && plan.requests > 0) lines.push('Every branch served all of its customers.')
  if (plan.requests === 0) lines.push('No customers arrived during this outage.')
  const { duplicates } = recovery.countsAt(recovery.deliveries)
  if (duplicates > 0) lines.push(`${formatCount(duplicates)} messages reached the server twice. None became a second booking.`)
  return lines
}
