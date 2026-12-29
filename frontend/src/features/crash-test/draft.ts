import { DomainError, validateAllocationPlan } from '../../domain'
import { scenarioPresets, type SimulationInput } from '../../simulation'

export type PresetKey = keyof typeof scenarioPresets
export const presetKeys = Object.keys(scenarioPresets) as PresetKey[]

/** One line per preset, describing its inputs. Results always come from the engine. */
export const presetNotes: Readonly<Record<PresetKey, string>> = {
  unexpectedRush: 'Most demand lands on one branch',
  wrongPrediction: 'The forecast favors the wrong branch',
  overCapacity: 'More requests than places',
  twoTerminals: 'Ten places split between two desks',
  quietPeriod: 'An outage with no demand',
}

export interface DraftBranch {
  readonly id: string
  readonly name: string
  readonly allocation: string
  readonly forecast: string
  readonly observed: string
}

/** Raw text from the form. It stays editable even while it is invalid. */
export interface Draft {
  readonly preset: PresetKey
  readonly capacity: string
  readonly duration: string
  readonly bookingValue: string
  readonly branches: readonly DraftBranch[]
}

export type BranchField = 'allocation' | 'forecast' | 'observed'
export type DraftErrors = Readonly<Record<string, string>>
export type ParsedDraft =
  | { readonly ok: true; readonly input: SimulationInput; readonly allocated: number; readonly reserve: number }
  | { readonly ok: false; readonly errors: DraftErrors; readonly allocated: number | null; readonly capacity: number | null }

export const engineLimit = 100_000
const sampleBookingValue = '12.500'

export function branchErrorKey(id: string, field: BranchField): string {
  return `${field}:${id}`
}

export function draftFromPreset(preset: PresetKey): Draft {
  const input: SimulationInput = scenarioPresets[preset].input
  const branches = input.branches ?? Object.keys(input.hourlyDemand).map(id => ({ id, name: id }))
  return {
    preset,
    capacity: String(input.capacity),
    duration: String(input.durationMinutes),
    bookingValue: sampleBookingValue,
    branches: branches.map(({ id, name }) => ({
      id, name,
      allocation: String(input.currentAllocation[id]!),
      forecast: String(input.hourlyDemand[id]!),
      observed: String(input.observedRequests[id]!),
    })),
  }
}

export function isModified(draft: Draft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(draftFromPreset(draft.preset))
}

function wholeNumber(text: string): number | null {
  const value = text.trim()
  if (!/^\d+$/.test(value)) return null
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : null
}

/** Dinars with up to three decimals become integer fils without floating point. */
export function parseJod(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(text.trim())
  if (!match) return null
  const fils = Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'))
  return Number.isSafeInteger(fils) ? fils : null
}

export function parseDraft(draft: Draft): ParsedDraft {
  const errors: Record<string, string> = {}
  const capacity = wholeNumber(draft.capacity)
  if (capacity === null) errors.capacity = 'Enter a whole number of rights.'
  else if (capacity > engineLimit) errors.capacity = 'The engine supports up to 100,000 rights.'

  const durationMinutes = wholeNumber(draft.duration)
  if (!durationMinutes) errors.duration = 'Enter at least 1 whole minute.'

  let bookingValueMinor: number | null = null
  if (draft.bookingValue.trim()) {
    bookingValueMinor = parseJod(draft.bookingValue)
    if (bookingValueMinor === null) errors.bookingValue = 'Use dinars with up to three decimals.'
  }

  const currentAllocation: Record<string, number> = {}
  const hourlyDemand: Record<string, number> = {}
  const observedRequests: Record<string, number> = {}
  let allocated: number | null = 0
  let requests: number | null = 0
  for (const branch of draft.branches) {
    const rights = wholeNumber(branch.allocation)
    if (rights === null) {
      errors[branchErrorKey(branch.id, 'allocation')] = `${branch.name}: rights must be a whole number.`
      allocated = null
    } else {
      currentAllocation[branch.id] = rights
      if (allocated !== null) allocated += rights
    }
    const forecast = branch.forecast.trim() === '' ? Number.NaN : Number(branch.forecast)
    if (!Number.isFinite(forecast) || forecast < 0) {
      errors[branchErrorKey(branch.id, 'forecast')] = `${branch.name}: forecast must be zero or more.`
    } else {
      hourlyDemand[branch.id] = forecast
    }
    const observed = wholeNumber(branch.observed)
    if (observed === null) {
      errors[branchErrorKey(branch.id, 'observed')] = `${branch.name}: actual requests must be a whole number.`
      requests = null
    } else {
      observedRequests[branch.id] = observed
      if (requests !== null) requests += observed
    }
  }
  if (requests !== null && requests > engineLimit) errors.requests = 'The engine supports up to 100,000 requests.'

  if (capacity !== null && allocated !== null && !errors.capacity) {
    if (allocated > capacity) {
      errors.allocation = `Branches hold ${allocated} rights but only ${capacity} exist. Remove ${allocated - capacity}.`
    } else {
      try {
        validateAllocationPlan(capacity, currentAllocation, draft.branches.map(branch => branch.id))
      } catch (error) {
        if (!(error instanceof DomainError)) throw error
        errors.allocation = error.message
      }
    }
  }

  if (Object.keys(errors).length > 0 || capacity === null || allocated === null || !durationMinutes) {
    return { ok: false, errors, allocated, capacity }
  }
  const preset: SimulationInput = scenarioPresets[draft.preset].input
  return {
    ok: true, allocated, reserve: capacity - allocated,
    input: {
      capacity, durationMinutes, currentAllocation, hourlyDemand, observedRequests,
      branches: draft.branches.map(({ id, name }) => ({ id, name })),
      ...(preset.seed !== undefined && { seed: preset.seed }),
      ...(bookingValueMinor !== null && { bookingValueMinor }),
    },
  }
}
