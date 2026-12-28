# Phase 05 frontend integration

The [terminal entry](../frontend/src/services/terminal.ts) exports six services. Import it from `../services/terminal` in a component under `frontend/src/features/`. The examples below use paths relative to `frontend/src/`. The [service interfaces](../frontend/src/types/services.ts), [offline models](../frontend/src/types/offline.ts) and [wire types](../frontend/src/types/domain.ts) are the source of truth. The existing [simulation service](../frontend/src/services/simulation.ts) stays independent.

## Initialize once

```ts
import {
  terminalService, bookingService, connectivityService, syncService, recoveryService, survivalService,
  TerminalError, ApiError,
} from './services/terminal'
import type { Enrollment, ConnectivityEvent, SyncStatus, BookingInput } from './services/terminal'

export async function startTerminal(
  onConnection: (event: ConnectivityEvent) => void,
  onSync: (state: SyncStatus) => void,
) {
  const unsubscribeConnection = connectivityService.subscribe(onConnection)
  const unsubscribeSync = syncService.subscribe(onSync)
  const readiness = await terminalService.start()
  return {
    readiness,
    connection: connectivityService.getState(),
    cleanup() {
      unsubscribeConnection()
      unsubscribeSync()
      terminalService.stop()
    },
  }
}
```

Mount once at the operational application boundary. Call cleanup when that boundary unmounts. If a component subscribes independently, remove its own listeners on unmount. The monitor belongs to the whole tab. The browser sender starts on `start()` for a retained enrollment or after successful provisioning. Keep the initial readings and refresh snapshots on changes. Browser connectivity events are hints. Use the service's live state for the terminal.

## Registration and activation

The operator uses the [admin endpoints](API_CONTRACT.md) separately from the terminal. For a custom dataset, create the event, register the terminal and issue a grant with a unique idempotency key. The seeded demos already have terminals and grants. The operator calls `POST /api/v1/datasets/{datasetId}/terminals/{terminalId}/provision` once and transfers its response to the intended profile. Only the terminal credential belongs in the enrollment.

```ts
export async function activateProfile(enrollment: Enrollment) {
  const state = await terminalService.getState()
  if (state.state !== 'UNPROVISIONED') return state
  return terminalService.provision(enrollment)
}
```

Call this on a deliberate provisioning action. The client checks live health, verifies the one-time activation and commits the inventory. Never put the operator token in a Vite variable, URL, browser store or enrollment. Never call provision on each mount. Use a fresh profile per terminal and generation. A lost activation response or incomplete local ledger requires operator review.

| State | Meaning |
| --- | --- |
| UNPROVISIONED | No local enrollment or previous marker |
| PROVISIONING | Activation is running in this tab |
| READY | Local ledger is valid, shell offline refresh is unverified |
| OFFLINE_READY | Local ledger and the controlled precached shell are available |
| RECOVERY_REQUIRED | Missing data, interrupted activation, authentication failure or hold |
| INVALID_GENERATION | The event or enrollment has been superseded |

Read `shellAvailable`, `databaseAvailable`, `storagePersistent`, `provisioned`, `assignedRights`, `remainingRights`, `pendingCount` and `lastSuccessfulContact` separately. A terminal with zero remaining rights can still waitlist. A storage persistence request is best effort. For a blocked profile, preserve all records and display the error.

## Public methods

| Service | Signature |
| --- | --- |
| terminalService | `start(): Promise<Readiness>`, `stop(): void`, `getState(): Promise<Readiness>` |
| terminalService | `provision(enrollment: Enrollment): Promise<Readiness>`, `snapshot(): Promise<TerminalSnapshot>` |
| terminalService | `getAssignedRights(): Promise<readonly Availability[]>`, `getSeatAvailability(): Promise<readonly Availability[]>` |
| terminalService | `confirmBooking(): Promise<BookingEvent>`, `synchronize(): Promise<SyncProgress>` |
| bookingService | `requestBooking(input: BookingInput): Promise<BookingResult>`, `getBookingById(id: string): Promise<BookingResult \| null>` |
| bookingService | `getRecentBookings(limit?: number): Promise<readonly BookingResult[]>`, `getWaitlistedRequests(): Promise<readonly BookingResult[]>` |
| connectivityService | `getState(): ConnectionState`, `checkNow(): Promise<ConnectionState>`, `subscribe(listener: (event: ConnectivityEvent) => void): () => void` |
| syncService | `getStatus(): Promise<SyncStatus>`, `getPendingOperations(): Promise<readonly BookingResult[]>` |
| syncService | `synchronize(): Promise<SyncProgress>`, `retry(): Promise<SyncProgress>`, `subscribe(listener: (status: SyncStatus) => void): () => void` |
| recoveryService | `getTimeline(): Promise<readonly OperationalEvent[]>` |
| survivalService | `getEstimate(observationMinutes?: number, minimumSamples?: number): Promise<SurvivalEstimate>` |

## Specific booking and boarding pass data

Use the opaque `rightId` for the request. A seat label is display metadata. `BOOKED` means confirmed at activation. `LOCAL_AVAILABLE` means the terminal holds an unspent right. `LOCAL_CONSUMED` means this profile spent it. `REMOTE_UNKNOWN` means this profile cannot confirm it and has no current remote status. Show the waitlist count separately. Use `locallyConfirmable` to enable confirmation and offer waitlisting for a known unavailable target.

```ts
export async function requestSeat(label: string, passengerDisplayName: string, operationId: string) {
  const state = await terminalService.getState()
  if (!state.scope || !state.flight || !['READY', 'OFFLINE_READY'].includes(state.state)) {
    throw new Error('Terminal unavailable')
  }
  const seats = await terminalService.getSeatAvailability()
  const seat = seats.find(item => item.label === label)
  if (!seat) throw new Error('Unknown seat')
  const input: BookingInput = {
    businessEventId: state.scope.businessEventId,
    requestedResourceId: seat.rightId,
    passengerDisplayName,
    operationId,
  }
  const result = await bookingService.requestBooking(input)
  const boardingPass = result.event.outcome === 'confirmed' && result.status !== 'rejected' ? {
    flight: state.flight,
    seat: result.resourceLabel,
    passenger: result.passengerDisplayName,
    bookingId: result.bookingId,
    terminalId: result.terminalId,
    recordedAt: result.recordedAt,
    synchronization: result.status,
  } : null
  return { result, boardingPass }
}
```

For a new interaction call `requestSeat('6C', 'Demo Passenger', crypto.randomUUID())`. Keep the same operation ID on retry. A repeated identical request returns the existing booking. A changed payload under that ID raises `operation-conflict`. A generic booking omits `requestedResourceId`. Passenger display names are synthetic, limited to 80 characters and local only. Refresh the booking via `getBookingById` after sync. A rejected confirmation requires review and stays spent. A waitlist has no boarding pass.

## Connectivity, synchronization and recovery

```ts
export async function refreshTerminal() {
  const connection = await connectivityService.checkNow()
  const status = await syncService.getStatus()
  const pending = await syncService.getPendingOperations()
  const estimate = await survivalService.getEstimate(15, 3)
  const timeline = await recoveryService.getTimeline()
  return { connection, status, pending, estimate, timeline }
}

export async function retryPending() {
  try {
    return await syncService.retry()
  } catch (error) {
    if (error instanceof TerminalError || error instanceof ApiError) {
      return { error: error.code, status: await syncService.getStatus() }
    }
    throw error
  }
}
```

`CONNECTED`, `CONNECTION_UNCERTAIN`, `OFFLINE`, `RECONNECTING`, `SYNCHRONIZING` and `SYNC_ERROR` describe backend reachability and delivery. The monitor automatically retries while active. The sync status reports attempted, accepted, duplicate, rejected, retryable and pending counts. Use `sending` for progress. A pending operation stays pending until its receipt commits. Distinguish `receipt.status === 'duplicate'` from a newly accepted operation. A rejected operation retains its reason.

Use the timeline's local sequence for playback. The device's `at` differs from `receivedAt` and `receipt.decidedAt` on acknowledgement events. Keep per-device clocks separate. The estimate counts actual local requests over the observation window. The default is 15 minutes and three samples. A null duration means unavailable. Zero means exhausted.

`TerminalError` provides `invalid-enrollment`, `recovery-required`, `invalid-generation`, `invalid-request`, `operation-conflict`, `unprovisioned`, `storage` and `invalid-receipt` codes. Browser storage or transport exceptions can also reject a call. Refresh the state after errors and preserve the original operation ID when the result is uncertain. See the [offline protocol](OFFLINE_PROTOCOL.md) for transaction details.
