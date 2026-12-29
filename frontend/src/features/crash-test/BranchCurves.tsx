import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useReducedMotion } from '../../utils/motion'
import { countThrough, type Track } from '../playback/track'
import type { RunResult } from './session'

/** Rights left at the end of each sampled minute, read from the event track. */
function remainingByMinute(track: Track, id: string, minutes: readonly number[]): number[] {
  const { allocation, confirmedAt } = track.branches[id]!
  const { requestCount, requestEnd, durationMinutes, introEnd } = track
  return minutes.map(minute => {
    // Request i arrives at floor(i * duration / total), so this counts arrivals before the minute ends.
    const arrived = Math.min(requestCount, Math.ceil(minute * requestCount / durationMinutes))
    return allocation - countThrough(confirmedAt, arrived === 0 ? introEnd : requestEnd[arrived - 1]!)
  })
}

const axis = { fill: 'var(--color-soft)', fontSize: 12 }

/** When each branch runs dry under either plan. All branches share one scale. */
export default function BranchCurves({ result }: { result: RunResult }) {
  const reducedMotion = useReducedMotion()
  const { input, tracks } = result
  const { durationMinutes } = input
  const charts = useMemo(() => {
    const samples = Math.min(durationMinutes, 240)
    const minutes = Array.from({ length: samples + 1 }, (_, i) => Math.round(i * durationMinutes / samples))
    return (input.branches ?? []).map(({ id, name }) => {
      const current = remainingByMinute(tracks.baseline, id, minutes)
      const recommended = remainingByMinute(tracks.recommended, id, minutes)
      return { id, name, data: minutes.map((minute, i) => ({ minute, current: current[i]!, recommended: recommended[i]! })) }
    })
  }, [input, tracks, durationMinutes])
  const top = Math.max(1, ...Object.values(tracks.baseline.allocation), ...Object.values(tracks.recommended.allocation))

  return (
    <figure>
      <figcaption className="flex justify-end">
        <span className="flex gap-5 text-sm text-soft">
          <span className="flex items-center gap-2"><svg viewBox="0 0 20 4" className="w-5" aria-hidden="true"><path d="M0 2h20" stroke="var(--color-soft)" strokeWidth="2" strokeDasharray="4 3" /></svg>Current</span>
          <span className="flex items-center gap-2"><svg viewBox="0 0 20 4" className="w-5" aria-hidden="true"><path d="M0 2h20" stroke="var(--color-accent)" strokeWidth="2" /></svg>Recommended</span>
        </span>
      </figcaption>
      <div className="mt-4 grid gap-6 sm:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
        {charts.map(({ id, name, data }) => (
          <div key={id}>
            <p className="mb-1 text-sm text-soft">{name}</p>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }} accessibilityLayer>
                  <CartesianGrid vertical={false} stroke="var(--color-line)" />
                  <XAxis dataKey="minute" type="number" domain={[0, durationMinutes]} ticks={[0, durationMinutes / 2, durationMinutes]} tickFormatter={value => `${Math.round(value)} min`} tick={axis} tickLine={false} axisLine={{ stroke: 'var(--color-line-strong)' }} interval="preserveStartEnd" />
                  <YAxis domain={[0, top]} tickCount={3} allowDecimals={false} width={38} tick={axis} tickLine={false} axisLine={false} />
                  <Tooltip
                    isAnimationActive={false} cursor={{ stroke: 'var(--color-line-strong)' }}
                    labelFormatter={minute => `Minute ${minute}`}
                    contentStyle={{ background: 'var(--color-raised)', border: '1px solid var(--color-line-strong)', borderRadius: 6, fontSize: 13 }}
                    labelStyle={{ color: 'var(--color-soft)' }} itemStyle={{ color: 'var(--color-ink)', padding: 0 }}
                  />
                  <Line name="Current" dataKey="current" type="stepAfter" stroke="var(--color-soft)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                  <Line name="Recommended" dataKey="recommended" type="stepAfter" stroke="var(--color-accent)" strokeWidth={2} dot={false} isAnimationActive={!reducedMotion} animationDuration={700} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}
      </div>
    </figure>
  )
}
