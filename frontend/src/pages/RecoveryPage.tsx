import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { SimulatedRecorder } from '../features/black-box/SimulatedRecorder'
import { BlackBoxPanel } from '../features/recovery/BlackBoxPanel'
import { enrollmentMarker } from '../offline/database'

/** An activated terminal opens on its own recorded history. The simulated recorder stays one step away. */
export default function RecoveryPage() {
  const [live, setLive] = useState(() => Boolean(localStorage.getItem(enrollmentMarker)))
  return live
    ? <BlackBoxPanel showSimulation={() => setLive(false)} />
    : <SimulatedRecorder actions={<Button onClick={() => setLive(true)}>Black Box</Button>} />
}
