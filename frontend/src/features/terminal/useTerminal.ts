import { useCallback, useEffect, useRef, useState } from 'react'
import { databaseName, enrollmentMarker } from '../../offline/database'
import {
  bookingService, connectivityService, survivalService, syncService, terminalService,
  type Availability, type BookingResult, type Readiness, type SyncStatus,
} from '../../services/terminal'
import type { SurvivalEstimate } from '../../types/domain'

export interface LiveDesk {
  readiness: Readiness
  inventory: readonly Availability[]
  history: readonly BookingResult[]
  waiting: number
  sync: SyncStatus | null
  estimate: SurvivalEstimate | null
}

export function useTerminal() {
  const [desk, setDesk] = useState<LiveDesk | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [activation, setActivation] = useState(false)
  const revision = useRef(0)
  const refresh = useCallback(async () => {
    const token = ++revision.current
    const readiness = await terminalService.getState()
    const data = readiness.provisioned ? await Promise.all([
      terminalService.getSeatAvailability(), bookingService.getRecentBookings(10),
      syncService.getStatus(), survivalService.getEstimate(),
      bookingService.getWaitlistedRequests(),
    ]) : null
    if (token === revision.current) {
      setDesk({
        readiness, inventory: data?.[0] ?? [], history: data?.[1] ?? [],
        sync: data?.[2] ?? null, estimate: data?.[3] ?? null,
        waiting: data?.[4].filter(row => row.status !== 'rejected').length ?? 0,
      })
    }
  }, [])

  useEffect(() => {
    let disposed = false
    let unsubscribe: (() => void) | undefined
    let timer: number | undefined
    const update = () => { void refresh().catch(() => setError('Local records require review.')) }
    async function restore() {
      // Browsing the simulation preview must not create a terminal database.
      if (!activation && !localStorage.getItem(enrollmentMarker) &&
          !(await indexedDB.databases?.())?.some(db => db.name === databaseName)) return
      if (disposed) return
      const state = await terminalService.start()
      if (disposed) return
      if (state.provisioned) {
        unsubscribe = syncService.subscribe(update)
        timer = window.setInterval(update, 30_000)
      }
      update()
    }
    void restore().catch(() => setError('Local storage unavailable.'))
    const detach = connectivityService.subscribe(update)
    return () => {
      disposed = true
      revision.current++
      detach()
      unsubscribe?.()
      window.clearInterval(timer)
    }
  }, [activation, refresh])

  const run = async (action: () => Promise<unknown>) => {
    setError(null)
    setBusy(true)
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Operation failed.')
    } finally {
      await refresh().catch(() => setError('Local records require review.'))
      setBusy(false)
    }
  }

  return {
    desk, error, busy, restoring: !desk && Boolean(localStorage.getItem(enrollmentMarker)),
    activate: (json: string) => run(async () => {
      let data
      try { data = JSON.parse(json) } catch { throw new Error('Choose a valid terminal enrollment file.') }
      await terminalService.provision(data)
      setActivation(true)
    }),
    book: (businessEventId: string, requestedResourceId?: string) => run(() =>
      bookingService.requestBooking({ businessEventId, ...(requestedResourceId && { requestedResourceId }) })),
    retry: () => run(() => syncService.retry()),
    connection: connectivityService.getState(),
  }
}
