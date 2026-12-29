# ISLAND · Phase 06 integration

The live pages use the same persistent terminal engine as the browser tests. Preview, Crash Test and Smart Rescue run in memory. Use the [public service entry](../frontend/src/services/islandExperience.ts) and [types](../frontend/src/types/experience.ts). From a file under `frontend/src/features/<feature>/`, import from `../../services/islandExperience`. The production build also exposes `/assets/islandExperience.js` and retains `/assets/terminal.js`.

## Start a local demo

Install Python 3.14 and Node 24 with npm 11. Use the [README](../README.md) to create the virtual environment and install dependencies. Use a fresh local SQLite path for the presentation. Keep the admin token in the backend shell only. The operator code is a separate random value for the Command Center login.

Linux or WSL, in `backend/` with the virtual environment active

```bash
source .venv/bin/activate
export ISLAND_DB_PATH="$(mktemp -d)/demo.sqlite3"
export ISLAND_ADMIN_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
export ISLAND_OPERATOR_CODE="$(python -c 'import secrets; print(secrets.token_urlsafe(18))')"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 &
server_pid=$!
```

Windows PowerShell, in `backend/`

```powershell
.\.venv\Scripts\Activate.ps1
$env:ISLAND_DB_PATH = Join-Path $env:TEMP ("island-" + [guid]::NewGuid() + ".sqlite3")
$env:ISLAND_ADMIN_TOKEN = python -c "import secrets; print(secrets.token_urlsafe(32))"
$env:ISLAND_OPERATOR_CODE = python -c "import secrets; print(secrets.token_urlsafe(18))"
$server = Start-Process -FilePath (Get-Command python).Source -ArgumentList "-m uvicorn app.main:app --host 127.0.0.1 --port 8000" -PassThru -NoNewWindow
```

After Uvicorn starts, use that same backend shell to issue the two enrollments. The first run initializes all three synthetic datasets and prints a temporary directory containing A.json and B.json. Each file contains one terminal's private, one-time credential. Keep the directory private, outside the repository. Remove the files after successful activation.

```bash
python -m app.demo last-seat
```

Read the **operator code only** from the backend shell with `printenv ISLAND_OPERATOR_CODE` or `$env:ISLAND_OPERATOR_CODE` in PowerShell. Keep it off the projector. In a separate shell in `frontend/` run

```bash
npm ci
npm run build
npm run preview
```

Use [the production preview](http://127.0.0.1:4173/terminal). The development server lacks the offline cache. Keep preview running if you stop the backend. Use this exact origin for activation and refresh.

1. Open two separate Chromium profiles, one for A and one for B. Two tabs or two incognito windows in the same profile can share a database. Use a third window for the operator.
2. Reload online once to activate the service worker. In Business Terminal select **Activate terminal** and choose the matching file. Check the ID, generation, **Ready for offline refresh** and **CONNECTED**. The preview before enrollment is disposable.
3. Open **Command Center → Live**, enter the operator code and select **IS-101 · Last Seat**. Check 31 confirmed and one unused assigned right. The terminal that can confirm 6C shows **Available here**. The other shows **Remote status unknown**.
4. In both terminal windows select **Offline** in Chromium DevTools Network, or stop Uvicorn with `kill "$server_pid"` or `Stop-Process -Id $server.Id`. Keep the shell running. Wait for **Island Mode** on both. Disconnecting public internet alone can leave localhost reachable.
5. Choose 6C on **B first**, then A. With A as owner, B waitlists and A confirms. Refresh both terminals while offline. Each keeps its outcome and pending operation. In the operator view, counts are server observations. A contact older than 30 seconds has unknown pending work.
6. Restore networking or restart Uvicorn with the same database and environment. Confirm accepted receipts and zero pending operations. **Retry sync** can be used again. The final ledger has 32 confirmed, one waitlisted and exactly one 6C confirmation. Open **Recovery Center** on each terminal for its Black Box.
7. After both queues drain, close the old profiles. Run `python -m app.demo last-seat --reset --owner B` and use the new files in **fresh profiles**. This retires the previous generation. Repeat B first. B confirms and A waitlists. Use `--owner A` for another fresh run. A reset cannot recover unsent records from retired devices.

For generic bookings use `python -m app.demo two-terminals` or `python -m app.demo branches` with separate unused profiles. Add `--reset` only to retire a previous demo generation. The three-branch Crash Test needs no activation. The [Last Seat reference](LAST_SEAT_DEMO.md) has the lower-level API flow. Physical devices require a shared reachable secure origin with HTTPS and a proxy to the same backend. The default preview binds to localhost.

## Terminal and operator contracts

Use [useTerminal](../frontend/src/features/terminal/useTerminal.ts) for the active desk. Its `desk` contains readiness, inventory, recent history, waitlist total, sync and survival estimate. `activate(json)`, `book(businessEventId, requestedResourceId?)` and `retry()` expose the actions. The app resumes retained profiles at startup. In standalone clients call `start()` once, provision only on explicit action and dispose subscriptions on unmount. Stop the monitor only when shutting down its owning app.

```ts
import {
  terminalService, bookingService, connectivityService, syncService, recoveryService,
  survivalService, lastSeatController, operatorService, blackBoxService,
  type Enrollment, type BookingResult,
} from '../../services/islandExperience'

export async function activate(file: File) {
  const enrollment: Enrollment = JSON.parse(await file.text())
  return terminalService.provision(enrollment)
}

export async function requestSeat(operationId: string): Promise<BookingResult> {
  const state = await terminalService.getState()
  const seat = (await terminalService.getSeatAvailability()).find(item => item.label === '6C')
  if (!state.scope || !seat || seat.state === 'BOOKED') throw new Error('No seat request available.')
  return bookingService.requestBooking({
    businessEventId: state.scope.businessEventId, requestedResourceId: seat.rightId,
    passengerDisplayName: 'Demo passenger', operationId,
  })
}

export async function observe(update: () => void) {
  await terminalService.start()
  const detach = connectivityService.subscribe(update)
  const unsubscribe = syncService.subscribe(update)
  update()
  return () => { detach(); unsubscribe() }
}
```

Use `BookingResult.event.outcome`, `resourceLabel`, `status`, `receipt` and `receivedAt` for confirmation or waitlisting. Keep the same operation ID on retries. `pending` means saved locally. Only accepted or duplicate receipts settle the operation. Show rejected entries and pause bookings on `RECOVERY_REQUIRED` or `INVALID_GENERATION`. `survivalService.getEstimate()` uses actual recent local requests. See the [Phase 05 guide](PHASE_05_FRONTEND_INTEGRATION.md) for remaining methods and errors.

The [operator hook](../frontend/src/features/command-center/useOperator.ts) polls every five seconds and aborts stale reads. For custom views use `await operatorService.signIn(code)`, then `commandCenter(datasetId, signal?)` or `recovery(datasetId, signal?)`. Sign out with `signOut()`. Keep code entry transient. Sessions use a scoped HttpOnly SameSite cookie and expire after eight hours or server restart. This single-process demo has separate bearer credentials for terminal activation and administration. The operator session can read reports and manage only Last Seat initialization and resets.

`allocated` is unused assigned inventory. Add `confirmed` for the original assignment. `available` is the central reserve. Display `asOf`, `lastSeenAt`, `lastSynchronizedAt`, `freshness` and `pending` as server observations. A null pending count means unknown. Manifest imports do not create device contact. A stale report may still contain valid historical confirmations.

## Last Seat controller

Operator actions require an operator session. `lastSeatController.initialize()` returns a `DemoScope` with the active owner. `reset(generation, 'A' | 'B')` and `reverseOwnership(scope)` require an explicit decision. Both create a new generation. After a controller reset, run the CLI without `--reset` to issue new files.

On an enrolled profile use `await lastSeatController.request('Demo passenger', operationId)`. The controller resolves the 6C label through inventory and uses the normal booking transaction. Call `disconnect()` after cutting the network and `reconnect()` after restoring it. These validate actual backend reachability and throw if the requested state is absent. A test harness may supply `createLastSeatController({ setOffline })` with an asynchronous browser-context network switch. `synchronize()` and `retry()` use the persistent outbox. See the [independent profile test](../frontend/e2e/live-pages.spec.ts).

## Black Box and counterfactuals

`recoveryService.getTimeline()` reads the local journal. `blackBoxService.incidents()` lists recorded outages. `await blackBoxService.load(incidentId?)` returns a replay at the end of the selected incident or the whole local history. Each event has a stable provisioning ID plus sequence, terminal ID, device timestamp, optional server receipt timestamp, inventory change and original typed event. Use `box.replay().step(1)`, `box.step(-1)` and `box.step(box.events.length)`. These return new frames. `current` follows the cursor and `summary` describes the entire recording. Older profiles may lack the new activation-allocation and request markers.

Local outcomes include pending operations. Rejections remove the outcome from the summary but quarantine the right. Duplicate receipts reconcile a single effect. Local unused rights exclude the imported manifest. Estimates use explicit positive prices in fils. Device sequence controls playback. Across devices, retain separate lanes and receipt timestamps. Clock skew can invalidate a merged order.

Use `blackBoxService.counterfactual(await operatorService.recovery('two-terminals'), { A: 5, B: 5 })` for interchangeable requests. It checks scope, distinct IDs, current reported queues, consistent totals and equal allocation size. It refuses specific seats or unresolved receipts. The historical result covers the recorded generation. The alternative is a **simulation** using the same recorded demand. Per-terminal totals suffice because requests consume interchangeable rights. Neither result includes unseen requests.

## Allocation and readiness

```ts
import { compareAllocations, rescueService } from '../../services/islandExperience'

const comparison = compareAllocations({
  capacity: 100, hourlyDemand: { amman: 60, irbid: 30, aqaba: 10 },
  scenarios: [
    { name: 'Rush', demand: { amman: 60, irbid: 30, aqaba: 10 } },
    { name: 'Holdout', demand: { amman: 25, irbid: 25, aqaba: 50 } },
  ],
})
const worst = comparison.robust.worstCase
const score = comparison.robust.score

const initial = rescueService.initialize(30, { A: 0, B: 30 }, { A: 20, B: 0 }, true)
const held = rescueService.transfer(initial, { id: 'T1', from: 'B', to: 'A', count: 20 }, true)
const transferred = rescueService.reconcile(held, 'T1')
const final = rescueService.confirmWaiting(transferred, 'A')
```

`compareAllocations` takes a forecast, optional reserve, optional branch minimums and named total-request scenarios. Equal and forecast use largest remainder after minimums. Robust compares the lowest fulfillment fractions using integer cross-products. For bounded inputs it enumerates every feasible split and prefers higher mean fulfillment on ties. For larger searches it compares equal, forecast and average demand shares and returns `exact: false`. Each plan exposes per-scenario confirmed, waitlisted, unused, stranded and fulfillment, plus mean, worst case, score and explanation. The score is the mean fulfillment across non-empty scenarios, weighted if supplied. Zero weight excludes only the score contribution. No eligible demand yields null. The score measures the supplied scenarios and carries no probability interpretation.

The comparison panel uses the current run, projected forecast and the compatible one-hour holdout, removing identical distributions. Smart Rescue is a separate **simulation**. It never reads live rights. Set the local link explicitly with `setLocalLink`. An interrupted transfer holds distinct unused rights until reconciliation. Retrying a completed ID has no effect. A changed payload conflicts. Without a local path, transfers and reconciliation are blocked. The simulation does not implement a peer protocol.
