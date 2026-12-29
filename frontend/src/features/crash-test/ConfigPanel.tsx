import { ChevronDown } from 'lucide-react'
import { useId } from 'react'
import { scenarioPresets } from '../../simulation'
import { formatCount, plural } from '../../utils/format'
import {
  branchErrorKey, isModified, presetKeys, presetNotes,
  type BranchField, type Draft, type ParsedDraft, type PresetKey,
} from './draft'

interface ConfigPanelProps {
  readonly draft: Draft
  readonly parsed: ParsedDraft
  readonly runError: string | null
  readonly onEdit: (draft: Draft) => void
  readonly onPreset: (preset: PresetKey) => void
}

/** Compact scenario choice for narrow screens and presentation mode. */
export function ScenarioSelect({ value, onChange, className = '' }: { value: PresetKey; onChange: (preset: PresetKey) => void; className?: string }) {
  return (
    <select aria-label="Scenario" className={`field ${className}`} value={value} onChange={event => onChange(event.target.value as PresetKey)}>
      {presetKeys.map(key => <option key={key} value={key}>{scenarioPresets[key].name}</option>)}
    </select>
  )
}

function AllocationMeter({ draft, parsed }: { draft: Draft; parsed: ParsedDraft }) {
  const capacity = parsed.ok ? parsed.input.capacity : parsed.capacity
  const { allocated } = parsed
  if (capacity === null || allocated === null) return null
  const scale = Math.max(1, capacity, allocated)
  const over = allocated > capacity
  return (
    <div className="mt-3">
      <div className="flex h-1.5 gap-0.5" aria-hidden="true">
        {draft.branches.map(branch => (
          <span key={branch.id} className={`rounded-full ${over ? 'bg-critical' : 'bg-accent'}`} style={{ width: `${Number(branch.allocation) / scale * 100}%` }} />
        ))}
        {allocated < capacity && <span className="flex-1 rounded-full bg-line-strong" />}
      </div>
      <p className="mt-2 text-sm text-soft">
        {formatCount(allocated)} of {plural(capacity, 'right')} allocated
        {allocated < capacity && `, ${formatCount(capacity - allocated)} kept in central reserve`}
      </p>
    </div>
  )
}

const columns: readonly { readonly field: BranchField; readonly label: string; readonly unit: string; readonly description: string }[] = [
  { field: 'allocation', label: 'Rights', unit: 'held now', description: 'Initial allocation' },
  { field: 'forecast', label: 'Forecast', unit: 'per hour', description: 'Forecast requests per hour' },
  { field: 'observed', label: 'Actual', unit: 'in outage', description: 'Actual requests during the outage' },
]

export function ConfigPanel({ draft, parsed, runError, onEdit, onPreset }: ConfigPanelProps) {
  const id = useId()
  const errors = parsed.ok ? {} : parsed.errors
  const messages = [...Object.values(errors), ...(runError ? [runError] : [])]
  const modified = isModified(draft)
  const invalid = (key: string) => key in errors ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-errors` } : {}

  function editBranch(branchId: string, field: BranchField, value: string) {
    onEdit({ ...draft, branches: draft.branches.map(branch => branch.id === branchId ? { ...branch, [field]: value } : branch) })
  }

  return (
    <form aria-label="Scenario configuration" className="flex flex-col gap-6" onSubmit={event => event.preventDefault()}>
      <fieldset>
        <legend className="mb-2 flex w-full items-baseline justify-between font-semibold">
          Scenario{modified && <span className="text-sm font-normal text-offline">Modified</span>}
        </legend>
        <div className="-mx-2">
          {presetKeys.map(key => (
            <label key={key} className="relative flex cursor-pointer items-start gap-3 rounded-control px-2 py-1.5 hover:bg-raised/60 has-checked:bg-raised has-focus-visible:outline-2 has-focus-visible:outline-accent-strong">
              <input type="radio" name={`${id}-scenario`} value={key} checked={draft.preset === key} onChange={() => onPreset(key)} className="mt-1 size-3.5 shrink-0 outline-none" />
              <span className="min-w-0">
                <span className="block leading-snug">{scenarioPresets[key].name}</span>
                <span className="block text-sm text-soft">{presetNotes[key]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm text-soft">
          Total rights
          <input inputMode="numeric" autoComplete="off" className="field text-base text-ink" value={draft.capacity} {...invalid('capacity')} onChange={event => onEdit({ ...draft, capacity: event.target.value })} />
        </label>
        <label className="grid gap-1.5 text-sm text-soft">
          Outage minutes
          <input inputMode="numeric" autoComplete="off" className="field text-base text-ink" value={draft.duration} {...invalid('duration')} onChange={event => onEdit({ ...draft, duration: event.target.value })} />
        </label>
      </div>

      <div>
        <table className="-mx-1.5 w-[calc(100%+0.75rem)] table-fixed border-separate border-spacing-x-1.5 border-spacing-y-1" aria-label="Branches">
          <thead>
            <tr className="text-left align-bottom text-sm text-soft">
              <th scope="col" className="w-[29%] font-normal">Branch</th>
              {columns.map(({ field, label, unit }) => <th key={field} scope="col" className="font-normal whitespace-nowrap">{label}<span className="block text-xs text-faint">{unit}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {draft.branches.map(branch => (
              <tr key={branch.id}>
                <th scope="row" className="truncate text-left font-normal">{branch.name}</th>
                {columns.map(({ field, description }) => (
                  <td key={field}>
                    <input
                      inputMode={field === 'forecast' ? 'decimal' : 'numeric'} autoComplete="off" className="field"
                      aria-label={`${branch.name}: ${description}`} value={branch[field]}
                      {...invalid(field === 'allocation' && 'allocation' in errors ? 'allocation' : branchErrorKey(branch.id, field))}
                      onChange={event => editBranch(branch.id, field, event.target.value)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <AllocationMeter draft={draft} parsed={parsed} />
        <div id={`${id}-errors`} role="alert" className="text-sm text-critical">
          {messages.map(message => <p key={message} className="mt-2">{message}</p>)}
        </div>
      </div>

      <details className="group border-t border-line pt-3">
        <summary className="flex min-h-8 list-none items-center justify-between text-soft hover:text-ink">
          Assumptions<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-2 grid gap-3">
          <label className="grid gap-1.5 text-sm text-soft">
            Sample value per booking (JOD)
            <input inputMode="decimal" autoComplete="off" placeholder="Not set" className="field text-base text-ink" value={draft.bookingValue} {...invalid('bookingValue')} onChange={event => onEdit({ ...draft, bookingValue: event.target.value })} />
          </label>
          <p className="text-sm text-soft">The forecast shapes the recommendation. Actual requests are what the outage delivers. Everything here is synthetic.</p>
        </div>
      </details>
    </form>
  )
}
