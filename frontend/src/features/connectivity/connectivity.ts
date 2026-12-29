import { createContext, useContext, useEffect, useState } from 'react'
import { checkHealth } from '../../services/health'
import type { Connectivity } from '../../types/services'

export interface ServerConnection {
  readonly status: Connectivity
  /** Browser time of the last successful health response. */
  readonly lastContact: Date | null
}

export const connectivityLabels: Readonly<Record<Connectivity, string>> = {
  checking: 'Checking server connection…',
  online: 'Server connected',
  unavailable: 'Server unavailable',
}

export const ConnectivityContext = createContext<ServerConnection>({ status: 'checking', lastContact: null })
export const useConnectivity = () => useContext(ConnectivityContext)

/** The Phase 01 probe: check immediately, then every 10 seconds. */
export function useServerProbe(enabled = true): ServerConnection {
  const [connection, setConnection] = useState<ServerConnection>({ status: 'checking', lastContact: null })

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    async function probe() {
      const status = await checkHealth(controller.signal)
      if (controller.signal.aborted) return
      setConnection(previous => ({ status, lastContact: status === 'online' ? new Date() : previous.lastContact }))
    }
    void probe()
    const interval = window.setInterval(probe, 10_000)
    return () => {
      controller.abort()
      window.clearInterval(interval)
    }
  }, [enabled])

  return connection
}

export function formatClock(time: Date): string {
  return time.toLocaleTimeString('en-GB')
}
