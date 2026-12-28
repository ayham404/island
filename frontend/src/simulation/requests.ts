import { DomainError, validateCount } from '../domain/validation'
import type { Forecast, Request, Scenario } from '../types/simulation'
import { validateForecast } from './allocation'

function validateDuration(minutes: number): void {
  validateCount(minutes, 'Outage duration')
  if (minutes === 0) throw new DomainError('invalid-input', 'Outage duration must be positive.')
}

export function forecastRequests(forecast: Forecast, durationMinutes: number): Readonly<Record<string, number>> {
  validateDuration(durationMinutes)
  const ids = validateForecast(forecast)
  return Object.fromEntries(ids.map(id => {
    const count = Math.round(forecast.hourlyDemand[id]! * durationMinutes / 60)
    validateCount(count, 'Projected requests')
    return [id, count]
  }))
}

// Mulberry32 has a defined 32-bit state, including seed zero.
function randomSource(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function explicitRequests(scenario: Scenario, total: number): readonly Request[] {
  const requests = scenario.requests!
  const counts = new Map<string, number>()
  let lastMinute = 0
  if (requests.length !== total) {
    throw new DomainError('invalid-input', 'Request sequence length must match observed demand.')
  }
  return Array.from(requests, request => {
    const { branchId, minute } = request
    validateCount(minute, 'Request minute')
    if (minute < lastMinute || minute >= scenario.durationMinutes) {
      throw new DomainError('invalid-input', 'Requests must be chronological and inside the outage.')
    }
    const count = (counts.get(branchId) ?? 0) + 1
    if (!Object.hasOwn(scenario.observedRequests, branchId) || count > scenario.observedRequests[branchId]!) {
      throw new DomainError('invalid-input', 'Request sequence must match observed demand by branch.')
    }
    counts.set(branchId, count)
    lastMinute = minute
    return { branchId, minute }
  })
}

export function generateRequests(scenario: Scenario): readonly Request[] {
  const { durationMinutes, observedRequests, seed = 0, bookingValueMinor = 0 } = scenario
  const ids = validateForecast(scenario)
  validateDuration(durationMinutes)
  validateCount(bookingValueMinor, 'Unit booking value')
  if (!Number.isSafeInteger(seed)) throw new DomainError('invalid-input', 'Seed must be a safe integer.')
  if (Object.keys(observedRequests).length !== ids.length || ids.some(id => !Object.hasOwn(observedRequests, id))) {
    throw new DomainError('invalid-input', 'Observed counts must cover exactly the registered branches.')
  }
  let total = 0
  for (const id of ids) {
    validateCount(observedRequests[id]!, `Observed requests for ${id}`)
    total += observedRequests[id]!
  }
  if (total > 100_000) throw new DomainError('simulation-limit', 'An outage supports up to 100,000 requests.')
  validateCount(total * bookingValueMinor, 'Total booking value')
  if (scenario.requests) return explicitRequests(scenario, total)

  const stream: string[] = []
  for (const id of ids) {
    for (let i = 0; i < observedRequests[id]!; i++) stream.push(id)
  }
  const random = randomSource(seed)
  for (let i = stream.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = stream[i]!
    stream[i] = stream[j]!
    stream[j] = swap
  }
  return stream.map((branchId, index) => ({
    branchId,
    minute: Number(BigInt(index) * BigInt(durationMinutes) / BigInt(total)),
  }))
}
