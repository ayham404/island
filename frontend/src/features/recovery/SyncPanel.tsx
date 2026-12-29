import { formatCount, formatPercent, missing } from '../../utils/format'
import type { SyncSummary } from './sync'

/** Receipt counts for one incident. Without a summary it says so instead of showing zeros. */
export function SyncPanel({ summary }: { summary: SyncSummary | null }) {
  const rows = [
    ['Accepted', summary?.accepted, 'First delivery, recorded by the server'],
    ['Duplicate', summary?.duplicate, 'Delivered again, counted once'],
    ['Rejected', summary?.rejected, 'Kept for review with a reason'],
    ['Pending', summary?.pending, 'No final receipt yet'],
  ] as const
  const progress = summary?.progress ?? null
  return (
    <section aria-label="Synchronization">
      <h3 className="flex items-baseline justify-between font-semibold">
        Synchronization<span className="text-sm font-normal text-soft">{summary ? formatPercent(progress === null ? null : Math.round(progress * 100)) : 'Not available in a simulation'}</span>
      </h3>
      <div className="mt-3 h-1 rounded-full bg-line">
        {progress !== null && <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress * 100}%` }} />}
      </div>
      <dl className="mt-3 grid gap-2">
        {rows.map(([label, value, note]) => (
          <div key={label} className="grid grid-cols-[6rem_3rem_1fr] items-baseline text-sm">
            <dt>{label}</dt>
            <dd className="font-semibold tabular-nums">{value === undefined ? missing : formatCount(value)}</dd>
            <dd className="text-soft">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
