export { processBooking, decideBooking, consumeRight } from './booking'
export {
  validateCapacity, validateAllocationPlan, generateSyntheticRights,
  isAvailable, remainingCapacity, verifyConservation,
} from './rights'
export { estimateSurvival } from './survival'
export { DomainError, type DomainErrorCode } from './validation'
export type {
  Branch, BusinessResource, ResourceRight, BookingRequest, BookingOperation,
  BookingState, BookingTransition, SurvivalInput, SurvivalEstimate,
} from '../types/domain'
