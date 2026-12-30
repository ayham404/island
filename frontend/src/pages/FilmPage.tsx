import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Film } from '../features/film/Film'
import { clamp } from '../features/film/motion'
import { DURATION, FPS } from '../features/film/timeline'

/** Frame-exact control for recording. Present only with `?capture`. */
export interface FilmCapture {
  readonly duration: number
  readonly fps: number
  readonly ready: Promise<void>
  seek(seconds: number): Promise<void>
}

declare global {
  interface Window { __islandFilm?: FilmCapture }
}

const query = () => new URLSearchParams(window.location.search)

/** `#t=12.5` or `?t=12.5` opens the film at that moment. */
function startTime(): number {
  const match = /(?:^|[#?&])t=(\d+(?:\.\d+)?)/.exec(window.location.hash + '&' + window.location.search.slice(1))
  return match ? clamp(Number(match[1]), 0, DURATION) : 0
}

async function fontsReady(): Promise<void> {
  await Promise.all([
    document.fonts.load('700 92px "Archivo Condensed"'),
    document.fonts.load('400 38px "Geist"'),
    document.fonts.load('600 32px "Geist"'),
    document.fonts.load('500 26px "Geist Mono"'),
  ])
  await document.fonts.ready
}

function useStageScale(): number {
  const fit = () => Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
  const [scale, setScale] = useState(fit)
  useEffect(() => {
    const resize = () => setScale(fit())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  return scale
}

export default function FilmPage() {
  const [capture] = useState(() => query().has('capture'))
  const [clean] = useState(() => query().has('clean'))
  const [time, setTime] = useState(startTime)
  const [playing, setPlaying] = useState(!capture)
  // Restarting the clock after a seek during playback.
  const [epoch, setEpoch] = useState(0)
  const clock = useRef(time)
  const scale = useStageScale()

  useLayoutEffect(() => { clock.current = time }, [time])

  useEffect(() => {
    if (!playing) return
    const origin = performance.now() - clock.current * 1000
    let frame = 0
    const tick = (now: number) => {
      const next = (now - origin) / 1000
      if (next >= DURATION) {
        setTime(DURATION)
        setPlaying(false)
        return
      }
      setTime(next)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, epoch])

  useLayoutEffect(() => {
    if (!capture) return
    window.__islandFilm = {
      duration: DURATION, fps: FPS, ready: fontsReady(),
      seek: seconds => new Promise(resolve => {
        flushSync(() => setTime(clamp(seconds, 0, DURATION)))
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
    }
    return () => { delete window.__islandFilm }
  }, [capture])

  useEffect(() => {
    if (capture) return
    const seek = (seconds: number) => {
      setTime(clamp(seconds, 0, DURATION))
      clock.current = clamp(seconds, 0, DURATION)
      setEpoch(value => value + 1)
    }
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === ' ' || key === 'k') {
        event.preventDefault()
        if (clock.current >= DURATION) { seek(0); setPlaying(true) }
        else setPlaying(value => !value)
      } else if (key === 'r' || key === 'home') {
        seek(0)
        setPlaying(true)
      } else if (key === 'arrowleft' || key === 'arrowright') {
        event.preventDefault()
        seek(clock.current + (key === 'arrowleft' ? -1 : 1))
      } else if (key === 'f') {
        void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {})
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [capture])

  return (
    <div className="film-viewport" data-capture={capture || undefined}>
      <div className="film-stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <Film time={time} clean={clean} />
      </div>
    </div>
  )
}
