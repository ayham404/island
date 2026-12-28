import { validateAllocationPlan, validateCapacity } from '../domain/rights'
import { DomainError, validateCount, validateId, validateOwners } from '../domain/validation'
import type { Allocation, AllocationRecommendation, Forecast } from '../types/simulation'

export function validateForecast(forecast: Forecast): string[] {
  const { capacity, hourlyDemand, branches, forecastMinutes = 60, reserve = 0 } = forecast
  validateCapacity(capacity)
  validateCount(reserve, 'Reserve')
  validateCount(forecastMinutes, 'Forecast period')
  if (reserve > capacity || forecastMinutes === 0) {
    throw new DomainError('invalid-input', 'Reserve must fit capacity and the forecast period must be positive.')
  }
  const ids = branches ? branches.map(branch => branch.id) : Object.keys(hourlyDemand)
  validateOwners(ids)
  for (const branch of branches ?? []) validateId(branch.name, 'Branch name')
  if (Object.keys(hourlyDemand).length !== ids.length || ids.some(id => !Object.hasOwn(hourlyDemand, id))) {
    throw new DomainError('invalid-input', 'Demand must cover exactly the registered branches.')
  }
  for (const id of ids) {
    const demand = hourlyDemand[id]!
    if (!Number.isFinite(demand) || demand < 0) {
      throw new DomainError('invalid-input', `Hourly demand for ${id} must be finite and nonnegative.`)
    }
  }
  return ids.sort()
}

// Convert the shortest decimal representation of each rate to a common integer scale.
// This preserves exact ties, including rates written in scientific notation.
function integerWeights(rates: readonly number[]): bigint[] {
  const parts = rates.map(rate => {
    const [mantissa, exponent = '0'] = String(rate).split('e')
    const [whole, fraction = ''] = mantissa!.split('.')
    return { digits: BigInt(whole + fraction), power: Number(exponent) - fraction.length }
  })
  const minimumPower = parts.reduce((min, part) => Math.min(min, part.power), 0)
  return parts.map(({ digits, power }) => digits * 10n ** BigInt(power - minimumPower))
}

function distribute(forecast: Forecast, reserve = forecast.reserve ?? 0) {
  const ids = validateForecast(forecast)
  const distributable = forecast.capacity - reserve
  const rates = ids.map(id => forecast.hourlyDemand[id]!)
  const equal = rates.every(rate => rate === 0)
  const units = equal ? rates.map(() => 1n) : integerWeights(rates)
  const total = units.reduce((sum, unit) => sum + unit, 0n)
  // Scale only the display ratios when the exact integer total exceeds Number's range.
  const scale = Number.isFinite(Number(total)) ? 1n : 10n ** BigInt(total.toString().length - 300)
  const weights = Object.fromEntries(ids.map((id, i) => [id, Number(units[i]! / scale) / Number(total / scale)]))
  const shares = ids.map((id, i) => {
    const numerator = units[i]! * BigInt(distributable)
    return { id, count: Number(numerator / total), remainder: numerator % total }
  })
  const leftover = distributable - shares.reduce((sum, share) => sum + share.count, 0)
  // Stable sort preserves ascending branch IDs for equal remainders.
  shares.sort((a, b) => a.remainder > b.remainder ? -1 : a.remainder < b.remainder ? 1 : 0)
  for (const share of shares.slice(0, leftover)) share.count++
  const recommended = Object.fromEntries(shares.map(share => [share.id, share.count]))
  if (validateAllocationPlan(forecast.capacity, recommended, ids) !== reserve) {
    throw new DomainError('conservation', 'Recommended allocation does not conserve the reserve.')
  }
  return { recommended, weights, reserve, equal, leftover }
}

export function recommend(forecast: Forecast): Allocation {
  return distribute(forecast).recommended
}

export function recommendAllocation(forecast: Forecast, original: Allocation): AllocationRecommendation {
  const originalReserve = validateAllocationPlan(forecast.capacity, original, Object.keys(forecast.hourlyDemand))
  const { recommended, weights, reserve, equal, leftover } = distribute(forecast, forecast.reserve ?? originalReserve)
  const difference = Object.fromEntries(Object.keys(recommended).map(id => [id, recommended[id]! - original[id]!]))
  const forecastMinutes = forecast.forecastMinutes ?? 60
  const basis = equal ? 'Equal weights because forecast demand is zero' : 'Weights from forecast hourly demand'
  const summary = `${basis} over ${forecastMinutes} minutes. ` +
    `Distribute ${forecast.capacity - reserve} rights and reserve ${reserve}. ` +
    `After rounding down, assign ${leftover} remaining rights by largest remainder, breaking ties by branch ID.`
  return { original: { ...original }, recommended, difference, weights, reserve, forecastMinutes, summary }
}
