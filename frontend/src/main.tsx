import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { checkHealth } from './services/health'
import type { Connectivity } from './types/services'
import './foundation.css'

const messages = {
  checking: 'Checking server connection…',
  online: 'Server connected',
  unavailable: 'Server unavailable',
}

function App() {
  const [status, setStatus] = useState<Connectivity>('checking')

  useEffect(() => {
    const controller = new AbortController()

    async function probe() {
      const result = await checkHealth(controller.signal)
      if (!controller.signal.aborted) setStatus(result)
    }

    void probe()
    const interval = window.setInterval(probe, 10_000)
    return () => {
      controller.abort()
      window.clearInterval(interval)
    }
  }, [])

  return (
    <main className="grid min-h-screen place-content-center bg-slate-950 px-6 text-white">
      <h1 className="text-5xl font-bold tracking-widest">ISLAND</h1>
      <p className="mt-2 text-lg">Business Never Stops.</p>
      <p role="status" className="mt-8 text-sm text-teal-200">{messages[status]}</p>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
