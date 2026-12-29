import { Pause, Play, RotateCcw, StepBack, StepForward, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, IconButton } from '../components/ui/Button'
import { Segments } from '../components/ui/Segments'
import { useSequence } from '../features/presentation/hooks'
import { RescueStage } from '../features/smart-rescue/RescueStage'
import { describeRescue, rescueHolds, rescueStory } from '../features/smart-rescue/story'

function Rescue({ localLink, onLink }: { localLink: boolean; onLink: (up: boolean) => void }) {
  const story = useMemo(() => rescueStory(localLink), [localLink])
  const holds = useMemo(() => rescueHolds(localLink), [localLink])
  const { sequence, beat, status } = useSequence(holds, false)
  const view = story[beat]!
  const { headline, detail } = describeRescue(view)
  const untouched = beat === 0 && status === 'paused'
  return (
    <div className="flex flex-1 flex-col px-4 py-5 md:min-h-0 md:px-6" data-paused={(status === 'paused' && beat > 0) || undefined}>
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div className="max-w-3xl min-w-0 flex-1 basis-80" aria-live="polite">
          <h2 className="display text-4xl 2xl:text-5xl">{headline}</h2>
          <p className="mt-2 text-lg text-soft">{detail}</p>
        </div>
        <div className="grid justify-items-start gap-2 sm:justify-items-end">
          <p className="provenance text-sm">Experimental simulation</p>
          <Segments label="Local link" value={localLink ? 'up' : 'down'} onChange={value => onLink(value === 'up')} options={[{ value: 'up', label: 'Local link up' }, { value: 'down', label: 'Local link down' }]} />
        </div>
      </div>
      <div className="fit py-4 md:min-h-96"><RescueStage view={view} /></div>
      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-line pt-4">
        <Button kind="primary" className="min-w-60 max-sm:w-full" onClick={() => untouched ? sequence.play() : sequence.toggle()}>
          {untouched ? <Users aria-hidden="true" /> : status === 'playing' ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {untouched ? 'Rescue waiting customers' : status === 'playing' ? 'Pause' : status === 'paused' ? 'Resume' : 'Play again'}
        </Button>
        <IconButton label="Previous step" disabled={beat === 0} onClick={() => sequence.show(beat - 1)}><StepBack aria-hidden="true" /></IconButton>
        <IconButton label="Next step" disabled={beat === story.length - 1} onClick={() => sequence.show(beat + 1)}><StepForward aria-hidden="true" /></IconButton>
        <IconButton label="Start again" disabled={untouched} onClick={() => sequence.show(0)}><RotateCcw aria-hidden="true" /></IconButton>
      </div>
    </div>
  )
}

export default function RescuePage() {
  const [localLink, setLocalLink] = useState(true)
  return <Rescue key={String(localLink)} localLink={localLink} onLink={setLocalLink} />
}
