import { compare, compareStrategies, recommend, recommendAllocation, simulate } from '../simulation'
import type { SimulationService } from '../types/services'

export const simulationService: SimulationService = {
  recommend, recommendAllocation, simulate, compare, compareStrategies,
}
