export type { ScenarioEvaluation, StrategyResult, StrategyComparison } from '../../types/experience'

export const strategyKeys = ['equal', 'forecast', 'robust'] as const
export type StrategyKey = (typeof strategyKeys)[number]
export const strategyLabels: Readonly<Record<StrategyKey, string>> = {
  equal: 'Equal split', forecast: 'Follow the forecast', robust: 'Robust plan',
}
