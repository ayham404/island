import type { SurvivalEstimate, SurvivalInput } from '../types/domain'
import { DomainError, validateCount } from './validation'

export function estimateSurvival({
  remainingRights, observedRequests, observationMinutes, minimumSamples = 1,
}: SurvivalInput): SurvivalEstimate {
  validateCount(remainingRights, 'Remaining rights')
  validateCount(observedRequests, 'Observed requests')
  validateCount(minimumSamples, 'Minimum samples')
  if (!Number.isFinite(observationMinutes) || observationMinutes <= 0) {
    throw new DomainError('invalid-input', 'Observation period must be positive and finite.')
  }
  const requestsPerMinute = observedRequests / observationMinutes
  if (!Number.isFinite(requestsPerMinute) || (observedRequests > 0 && requestsPerMinute === 0)) {
    throw new DomainError('invalid-input', 'Request rate is outside the supported numeric range.')
  }
  if (remainingRights === 0) return { available: true, requestsPerMinute, minutes: 0, reason: null }
  if (observedRequests === 0) {
    return { available: false, requestsPerMinute, minutes: null, reason: 'no-demand' }
  }
  if (observedRequests < minimumSamples) {
    return { available: false, requestsPerMinute, minutes: null, reason: 'insufficient-history' }
  }
  const minutes = remainingRights / requestsPerMinute
  if (!Number.isFinite(minutes)) throw new DomainError('invalid-input', 'Estimate exceeds the numeric range.')
  return { available: true, requestsPerMinute, minutes, reason: null }
}
