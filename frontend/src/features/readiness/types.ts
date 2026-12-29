import type { Allocation } from '../../simulation'

/*
 * Same shapes as `StrategyComparison` in types/experience.ts (Phase 06), so Codex's result
 * can be passed in directly. Replace these with that import once it is on main.
 */
export interface ScenarioEvaluation {
  readonly name: string
  readonly demand: Allocation
  readonly weight?: number
  readonly requests: number
  readonly confirmed: number
  readonly waitlisted: number
  readonly unused: number
  readonly stranded: number
  readonly fulfillment: number | null
}

export interface StrategyResult {
  readonly allocation: Allocation
  readonly scenarios: readonly ScenarioEvaluation[]
  readonly score: number | null
  readonly average: number | null
  readonly worstCase: number | null
  readonly explanation: string
}

export interface StrategyComparison {
  readonly equal: StrategyResult
  readonly forecast: StrategyResult
  readonly robust: StrategyResult
  readonly exact: boolean
  readonly recommendation: string
}

export const strategyKeys = ['equal', 'forecast', 'robust'] as const
export type StrategyKey = (typeof strategyKeys)[number]
export const strategyLabels: Readonly<Record<StrategyKey, string>> = {
  equal: 'Equal split', forecast: 'Follow the forecast', robust: 'Robust plan',
}
