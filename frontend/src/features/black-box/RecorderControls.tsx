import { Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { IconButton } from '../../components/ui/Button'
import { Segments } from '../../components/ui/Segments'
import { playbackSpeeds, type PlaybackSpeed } from '../playback/controller'
import { usePlaybackStatus, usePlaybackValue } from '../playback/hooks'
import { chapterAt, stepChapter, type Recording } from './recorder'

const steps = 1000

interface RecorderControlsProps {
  readonly recording: Recording
  readonly speed: PlaybackSpeed
  readonly onSpeed: (speed: PlaybackSpeed) => void
}

/** Transport and tape for the whole incident, from the last connected moment to reconciliation. */
export function RecorderControls({ recording, speed, onSpeed }: RecorderControlsProps) {
  const { playback, chapters, restoredAt } = recording
  const range = useRef<HTMLInputElement>(null)
  const status = usePlaybackStatus(playback)
  const current = usePlaybackValue(playback, source => chapterAt(chapters, source.getFrame().share), 0)
  const minute = usePlaybackValue(playback, source => source.getFrame().minute, 0)
  const recovering = usePlaybackValue(playback, source => source.getFrame().delivered !== null, false)

  // The thumb follows every frame without rendering React.
  useEffect(() => {
    const update = () => {
      if (!range.current) return
      const { share } = playback.getFrame()
      range.current.value = String(Math.round(share * steps))
      range.current.style.setProperty('--played', `${share * 100}%`)
    }
    update()
    return playback.subscribe(update)
  }, [playback])

  function step(delta: 1 | -1) {
    playback.pause()
    playback.seekShare(stepChapter(chapters, playback.getFrame().share, delta).share)
  }
  const label = status === 'playing' ? 'Pause' : status === 'finished' ? 'Replay' : 'Play'
  const when = recovering ? 'Recovery' : `Minute ${minute} of ${playback.track.durationMinutes}`

  return (
    <div className="recorder" role="group" aria-label="Flight recorder">
      <div className="recorder-tape">
        <span className="recorder-region" style={{ left: `${restoredAt * 100}%` }}>Recovery</span>
        {chapters.map(({ id, share, kind, title }, index) => (
          <button
            key={id} type="button" className="recorder-mark" data-kind={kind} data-passed={index <= current || undefined}
            style={{ left: `${share * 100}%` }} title={title} aria-label={`Go to: ${title}`} tabIndex={-1}
            onClick={() => { playback.pause(); playback.seekShare(share) }}
          />
        ))}
        <input
          ref={range} type="range" min={0} max={steps} defaultValue={0} className="timeline-range" aria-label="Outage timeline"
          aria-valuetext={`${when}. ${chapters[current]!.title}`} onChange={event => playback.seekShare(Number(event.target.value) / steps)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex">
          <IconButton label="Previous event" onClick={() => step(-1)}><StepBack aria-hidden="true" /></IconButton>
          <IconButton label={label} onClick={() => playback.toggle()}>{status === 'playing' ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</IconButton>
          <IconButton label="Next event" disabled={status === 'finished'} onClick={() => step(1)}><StepForward aria-hidden="true" /></IconButton>
          <IconButton label="Restart" onClick={() => playback.restart()}><RotateCcw aria-hidden="true" /></IconButton>
        </div>
        <p className="min-w-0 flex-1 text-lg max-sm:order-first max-sm:basis-full" aria-live="polite"><b className="font-semibold">{chapters[current]!.title}</b> <span className="font-mono text-sm text-soft">{when}</span></p>
        <Segments label="Playback speed" value={speed} options={playbackSpeeds.map(value => ({ value, label: `${value}×` }))} onChange={onSpeed} />
      </div>
    </div>
  )
}
