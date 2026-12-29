import { formatCount } from '../../utils/format'
import { strategyKeys, strategyLabels, type StrategyComparison, type StrategyResult } from './types'

const floor = 50
const place = (value: number) => `${Math.max(0, (value - floor) / (100 - floor)) * 100}%`

function marksOf({ scenarios }: StrategyResult) {
  const marks = new Map<number, { readonly value: number; names: string[]; expected: boolean }>()
  for (const [index, { name, fulfillment }] of scenarios.entries()) {
    const value = Math.round(fulfillment ?? 0)
    const mark = marks.get(value) ?? { value, names: [], expected: false }
    marks.set(value, { value, names: [...mark.names, name], expected: mark.expected || index === 0 })
  }
  return [...marks.values()].sort((a, b) => a.value - b.value)
}

/** Best and worst day of each plan on one scale. A short bar means few surprises. */
export function StrategyRange({ comparison, names }: { comparison: StrategyComparison; names: ReadonlyMap<string, string> }) {
  const best = Math.max(...strategyKeys.map(key => comparison[key].worstCase ?? 0))
  return (
    <div className="ranges">
      <p className="ranges-key">
        <span><i data-expected="" />Forecast is right</span><span><i />Demand surprises us</span>
        <b>Worst day</b>
      </p>
      {strategyKeys.map((key, index) => {
        const result = comparison[key]
        const marks = marksOf(result)
        const worst = Math.round(result.worstCase ?? 0)
        return (
          <section key={key} className="range" aria-label={strategyLabels[key]} data-best={result.worstCase === best || undefined} style={{ animationDelay: `${index * 180}ms` }}>
            <div>
              <h3 className="display">{strategyLabels[key]}</h3>
              <p>{[...names].map(([id, name]) => `${name} ${formatCount(result.allocation[id]!)}`).join(' · ')}</p>
            </div>
            <div className="range-track">
              <span className="range-line" style={{ left: place(marks[0]!.value), right: `calc(100% - ${place(marks.at(-1)!.value)})` }} />
              {marks.map(({ value, expected, names: when }) => (
                <span key={value} className="range-mark" data-expected={expected || undefined} style={{ left: place(value) }} title={when.join(', ')}><i /><b>{value}</b></span>
              ))}
            </div>
            <p className="range-worst"><b>{worst}</b><span>of 100 served</span></p>
          </section>
        )
      })}
    </div>
  )
}
