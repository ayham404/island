# ISLAND Airways — The Last Seat

**Two Judges. One Seat. Zero Internet.**

ISLAND Airways is a fictional reservation scenario. IS-101 flies from Amman (AMM) to Aqaba (AQJ). The same general booking engine powers the three-branch simulation, two-terminal demo and this flight. There are eight rows with four seats each. The initial manifest contains 31 confirmations. Only 6C remains. The server maps the display label to an opaque right ID, currently R23.

## Start locally

For the live pages use the [Phase 06 guide](PHASE_06_INTEGRATION.md). The following procedure describes the lower-level API and service path. Set `ISLAND_ADMIN_TOKEN` in the backend shell and run Uvicorn. From frontend/ run `npm ci`, `npm run build` and `npm run preview`. Open http://127.0.0.1:4173 in two separate browser profiles. A second tab in one profile shares the first terminal's IndexedDB. Wait for service worker activation and reload once online so the worker controls the page.

The operator performs administrative requests separately. The example uses a shell with the operator token already set. Keep the credential out of the browser application and source files.

```bash
curl -fsS -X POST -H "Authorization: Bearer $ISLAND_ADMIN_TOKEN" http://127.0.0.1:8000/api/v1/demo/last-seat/initialize
```

Initialization is idempotent. Use the actual returned `businessEventId` and `allocationGeneration`. This endpoint affects only the flight demo. For the other datasets use `POST /api/v1/demo/initialize`.

- **Three branches** — The Phase 02 Crash Test is independent of the backend. Run `simulationService.compareStrategies(scenarioPresets.unexpectedRush.input)` using the [handoff](HANDOFF.md) examples. The central `branches` demo separately assigns 34, 33 and 33 rights to `amman`, `irbid` and `aqaba`.
- **Two terminals** — Use the `two-terminals` scope to provision A and B. With both offline, submit seven requests per device using the generic booking action. A confirms six and B confirms four. Refresh offline, reconnect and verify 10 confirmations and four waitlists.
- **Last Seat** — Use `last-seat` and the following workflow. Initial ownership is A. The [API contract](API_CONTRACT.md) includes all methods and response examples.

## Prepare the terminals

The operator sends the scope to `POST /api/v1/datasets/last-seat/terminals/A/provision` and `POST /api/v1/datasets/last-seat/terminals/B/provision` once each. The body contains only the two scope fields.

```json
{"businessEventId":"event-flight-1","allocationGeneration":1}
```

Transfer each returned enrollment privately to the matching profile. The terminal credential is for that profile only. Never reuse an enrollment in a second browser. A loss of local records requires the operator recovery workflow. For a new demo, use a fresh generation and new profiles.

For a service-level check, use the production service module in each profile's browser console. The following example expects `enrollment` to be the operator-provided JSON object for this profile. Use synthetic data only.

```js
const services = await import('/assets/terminal.js')
const { terminalService, connectivityService, bookingService, syncService } = services
await terminalService.start()
const readiness = await terminalService.provision(enrollment)
const seats = await terminalService.getSeatAvailability()
const last = seats.find(seat => seat.label === '6C')
```

Confirm `OFFLINE_READY` and check the 31 booked seats. The owner sees `LOCAL_AVAILABLE`. The other profile sees `REMOTE_UNKNOWN` with `locallyConfirmable: false`. The initial manifest is real accepted history. Its imported bookings occupy sequences 1–15 for A and 1–16 for B. They generate no fake device contact.

## Disconnect and request 6C

Use the browser's Network panel to switch both profiles offline. Alternatively, stop Uvicorn while keeping the local preview running. Verify each terminal reports `OFFLINE` after failed health requests. The initial state can briefly be `CONNECTION_UNCERTAIN`. Use `await connectivityService.checkNow()` for a manual probe.

Submit one request per terminal as close together as practical. Each judge uses a different synthetic display name.

```js
const result = await bookingService.requestBooking({
  businessEventId: readiness.scope.businessEventId,
  requestedResourceId: last.rightId,
  operationId: crypto.randomUUID(),
  passengerDisplayName: 'Demo Passenger',
})
```

The assigned terminal confirms. The other records a waitlist for the same target. Both operations remain pending. Refresh both pages while disconnected. Reimport the module and call `await services.terminalService.start()` in the new document. Inspect `await services.bookingService.getRecentBookings()` and `await services.syncService.getPendingOperations()`. The owner shows `LOCAL_CONSUMED`, and the other profile still has unknown remote state.

For the 10-right demo, omit the target and submit a fresh request ID for each request.

```js
for (let i = 0; i < 7; i++) {
  await bookingService.requestBooking({ businessEventId: readiness.scope.businessEventId })
}
```

## Reconnect and verify

Restore the network or restart the backend against the same SQLite file. Leave both browser profiles open. The sender resumes automatically. Check `await services.syncService.getStatus()` for zero pending and inspect `await services.recoveryService.getTimeline()`. Use `retry()` if a manual recovery check is needed.

The operator can inspect the server report using the same private admin environment.

```bash
curl -fsS -H "Authorization: Bearer $ISLAND_ADMIN_TOKEN" http://127.0.0.1:8000/api/v1/datasets/last-seat/recovery
```

Check 33 accepted requests, 32 confirmed, one waitlisted and exactly one confirmation for the ID associated with 6C. The waitlist has a null `rightId` and retains `requestedRightId`. Repeat synchronization and compare totals. The test suite also resends the original wire batches twice to verify duplicate recognition.

## Reverse ownership

After both queues drain, explicitly reset only the flight dataset with `POST /api/v1/demo/last-seat/reset`. Replace the sample generation with the current value.

```json
{"confirm":"RESET_DEMO","expectedGeneration":1,"authorizedTerminal":"B"}
```

Use the returned new scope. The original credentials belong to the retired generation. Provision A and B again in new, isolated profiles. Repeat the challenge. B now confirms and A waitlists. A subsequent reset with `authorizedTerminal: "A"` restores the initial distribution. No rights transfer occurs between active terminals.

## Two physical devices

Use a private network origin with HTTPS and a certificate trusted by both devices. Serve the production build and proxy `/api` to the same central backend under that origin. Localhost is a secure context on the same device. A plain HTTP LAN address generally cannot register the service worker or use secure-context APIs. Keep the origin stable through the demonstration.

Provision each browser before disconnecting. Disable the actual Wi-Fi and cellular paths to the server, or stop the server. Disconnecting public internet can leave a LAN backend reachable. Confirm connectivity using the health probe and verify the shell and queued operations after an offline refresh. Restore access and inspect the report. The automated suite uses Chromium profiles on one machine. Physical devices still require verification.
