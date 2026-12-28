import type { SimulationInput } from '../types/simulation'

export interface ScenarioPreset {
  readonly name: string
  readonly input: SimulationInput
}

const branches = [
  { id: 'amman', name: 'Amman' },
  { id: 'irbid', name: 'Irbid' },
  { id: 'aqaba', name: 'Aqaba' },
]
const standard = {
  capacity: 100, durationMinutes: 60, seed: 42, branches,
  currentAllocation: { amman: 34, irbid: 33, aqaba: 33 },
  hourlyDemand: { amman: 60, irbid: 30, aqaba: 10 },
}

export const scenarioPresets = {
  unexpectedRush: {
    name: 'The Unexpected Rush',
    input: { ...standard, observedRequests: { amman: 60, irbid: 30, aqaba: 10 } },
  },
  wrongPrediction: {
    name: 'The Wrong Prediction',
    input: { ...standard, observedRequests: { amman: 25, irbid: 25, aqaba: 50 } },
  },
  overCapacity: {
    name: 'Over Capacity',
    input: {
      ...standard,
      hourlyDemand: { amman: 70, irbid: 50, aqaba: 30 },
      observedRequests: { amman: 70, irbid: 50, aqaba: 30 },
    },
  },
  twoTerminals: {
    name: 'Two Terminals, One Outage',
    input: {
      capacity: 10, durationMinutes: 60, seed: 42,
      branches: [{ id: 'A', name: 'Terminal A' }, { id: 'B', name: 'Terminal B' }],
      currentAllocation: { A: 6, B: 4 },
      hourlyDemand: { A: 7, B: 7 },
      observedRequests: { A: 7, B: 7 },
    },
  },
  quietPeriod: {
    name: 'Quiet Period',
    input: {
      ...standard,
      hourlyDemand: { amman: 0, irbid: 0, aqaba: 0 },
      observedRequests: { amman: 0, irbid: 0, aqaba: 0 },
    },
  },
} as const satisfies Record<string, ScenarioPreset>
