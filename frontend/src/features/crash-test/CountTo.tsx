import { animate } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useReducedMotion } from '../../utils/motion'

interface CountToProps {
  readonly from: number
  readonly to: number
  readonly delayMs: number
  readonly format: (value: number) => string
}

/** Counts between two engine results. It always ends on the exact value. */
export function CountTo({ from, to, delayMs, format }: CountToProps) {
  const text = useRef<HTMLSpanElement>(null)
  const reducedMotion = useReducedMotion()
  useEffect(() => {
    const element = text.current
    if (!element || reducedMotion || from === to) return
    element.textContent = format(from)
    const controls = animate(from, to, {
      duration: 0.9, delay: delayMs / 1000, ease: [0.3, 0, 0.1, 1],
      onUpdate: value => { element.textContent = format(Math.round(value)) },
      onComplete: () => { element.textContent = format(to) },
    })
    return () => {
      controls.stop()
      element.textContent = format(to)
    }
  }, [from, to, delayMs, format, reducedMotion])
  return <span ref={text}>{format(to)}</span>
}
