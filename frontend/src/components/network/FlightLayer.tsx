import { useLayoutEffect, useRef } from 'react'
import { hexPath } from './lattice'
import { flightMs, type Flight, type StageLayout } from './layout'

/** Rights crossing from one island to another in a proposed plan. */
export function FlightLayer({ flights, layout }: { flights: readonly Flight[]; layout: StageLayout }) {
  const root = useRef<SVGGElement>(null)

  useLayoutEffect(() => {
    const cells = root.current?.children
    if (!cells) return
    const running = flights.map((flight, i) => {
      const { from, to, delayMs } = flight
      const lift = Math.min(150, Math.abs(to.x - from.x) * 0.24)
      const keyframes = Array.from({ length: 13 }, (_, step) => {
        const t = step / 12
        const x = from.x + (to.x - from.x) * t
        const y = from.y + (to.y - from.y) * t - 4 * lift * t * (1 - t)
        return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`, opacity: step === 12 ? 0 : 1 }
      })
      return cells[i]!.animate(keyframes, {
        duration: flightMs, delay: delayMs, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'both',
      })
    })
    return () => running.forEach(animation => animation.cancel())
  }, [flights])

  if (flights.length === 0) return null
  return (
    <svg className="flights" width={layout.width} height={layout.height} aria-hidden="true">
      <g ref={root}>
        {flights.map((_, i) => <path key={i} d={hexPath(layout.spacing, 0.9)} />)}
      </g>
    </svg>
  )
}
