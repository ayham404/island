import { scenarioPresets, type SimulationInput } from '../../simulation'

/** The network the readiness score describes, and the demand patterns it is tested against. */
export const readinessInput: SimulationInput = scenarioPresets.unexpectedRush.input

export const readinessScenarios = [
  { name: 'Forecast is right', demand: scenarioPresets.unexpectedRush.input.observedRequests },
  { name: 'Aqaba surges instead', demand: scenarioPresets.wrongPrediction.input.observedRequests },
] as const
