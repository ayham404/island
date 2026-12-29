import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { playbackSpeeds, type Playback, type PlaybackSpeed } from '../../features/playback/controller'
import { usePlaybackStatus, usePlaybackValue } from '../../features/playback/hooks'
import { IconButton } from '../ui/Button'
import { Segments } from '../ui/Segments'

const speedOptions = playbackSpeeds.map(value => ({ value, label: `${value}×` }))
const steps = 1000

function Timeline({ playback, names }: { playback: Playback; names: ReadonlyMap<string, string> }) {
  const range = useRef<HTMLInputElement>(null)
  const { track } = playback
  const minute = usePlaybackValue(playback, source => source.getFrame().minute, 0)

  // The thumb follows every frame directly. React renders only when the minute changes.
  useEffect(() => {
    const update = () => {
      const input = range.current
      if (!input) return
      const { progress } = playback.getFrame()
      input.value = String(Math.round(progress * steps))
      input.style.setProperty('--played', `${progress * 100}%`)
    }
    update()
    return playback.subscribe(update)
  }, [playback])

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="timeline-track min-w-0 flex-1">
        {track.milestones
          .filter(({ type }) => type === 'ALLOCATION_EXHAUSTED')
          .map(({ sequence, minute: at, type, branchId, position }) => (
            <span
              key={sequence} className="timeline-marker" data-type={type}
              style={{ left: `calc(7px + (100% - 14px) * ${position})` }}
              title={`${names.get(branchId ?? '') ?? branchId} ran out at minute ${at}`}
            />
          ))}
        <input
          ref={range} type="range" min={0} max={steps} defaultValue={0} className="timeline-range"
          aria-label="Outage timeline" aria-valuetext={`Minute ${minute} of ${track.durationMinutes}`}
          onChange={event => playback.seek(Number(event.target.value) / steps)}
        />
      </div>
      <p className="w-25 shrink-0 text-right text-sm whitespace-nowrap text-soft tabular-nums in-data-presenting:w-36 in-data-presenting:text-lg max-sm:w-auto">
        Minute <b className="font-semibold text-ink">{minute}</b> / {track.durationMinutes}
      </p>
    </div>
  )
}

interface TransportProps {
  readonly playback: Playback
  readonly names: ReadonlyMap<string, string>
  readonly speed: PlaybackSpeed
  readonly onSpeed: (speed: PlaybackSpeed) => void
}

export function Transport({ playback, names, speed, onSpeed }: TransportProps) {
  const status = usePlaybackStatus(playback)
  const label = status === 'playing' ? 'Pause' : status === 'paused' ? 'Resume' : status === 'finished' ? 'Replay' : 'Play'
  return (
    <div role="group" aria-label="Playback" className="contents sm:flex sm:min-w-0 sm:flex-1 sm:items-center sm:gap-1">
      <IconButton label={label} onClick={() => playback.toggle()}>
        {status === 'playing' ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </IconButton>
      <IconButton label="Restart" onClick={() => playback.restart()}><RotateCcw aria-hidden="true" /></IconButton>
      <IconButton label="Skip to end" disabled={status === 'finished'} onClick={() => playback.skip()}><SkipForward aria-hidden="true" /></IconButton>
      <div className="order-last flex basis-full items-center gap-3 sm:order-none sm:ml-3 sm:min-w-0 sm:flex-1 sm:basis-0">
        <Timeline playback={playback} names={names} />
        <label className="shrink-0 2xl:hidden">
          <span className="sr-only">Playback speed</span>
          <select className="field w-18! text-sm" value={speed} onChange={event => onSpeed(Number(event.target.value) as PlaybackSpeed)}>
            {speedOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <div className="hidden shrink-0 2xl:block"><Segments label="Playback speed" value={speed} options={speedOptions} onChange={onSpeed} /></div>
      </div>
    </div>
  )
}
