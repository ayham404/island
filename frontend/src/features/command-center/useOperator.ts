import { useEffect, useState } from 'react'
import { operatorService } from '../../services/operator'
import { ApiError } from '../../services/terminal-api'
import type { LiveSnapshot } from '../../types/experience'

export function useOperator(active: boolean, dataset: string) {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null)
  const [authenticated, setAuthenticated] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(value => value + 1)
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    let timer: number | undefined
    async function read() {
      try {
        const data = await operatorService.commandCenter(dataset, controller.signal)
        if (controller.signal.aborted) return
        setSnapshot(data)
        setAuthenticated(true)
        setError(null)
      } catch (cause) {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) {
          setAuthenticated(false)
          setSnapshot(null)
          setError('Sign in to view server records.')
          return
        }
        if (cause instanceof ApiError && cause.status === 404) {
          setAuthenticated(true)
          setError('This dataset has not been initialized. Choose another dataset.')
        } else setError('Server data unavailable. Last known snapshot only.')
      }
      timer = window.setTimeout(read, 5000)
    }
    void read()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [active, dataset, revision])

  return {
    snapshot: active && snapshot?.datasetId === dataset ? snapshot : null,
    authenticated, error, refresh,
    async signIn(code: string) {
      try {
        await operatorService.signIn(code)
        setAuthenticated(true)
        refresh()
      } catch {
        setError('Operator sign-in failed. Check the code and server connection.')
      }
    },
    async signOut() {
      try {
        await operatorService.signOut()
        setAuthenticated(false)
        setSnapshot(null)
        refresh()
      } catch {
        setError('Sign-out failed. Retry when the server is reachable.')
      }
    },
  }
}
