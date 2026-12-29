# ISLAND API v1

Use same-origin `/api/v1`, JSON, camelCase names and UTC timestamps. Identifiers are 1–128 ASCII letters, digits, dots, colons, underscores or hyphens, starting with a letter or digit. Counts are safe integers. Time inputs use ISO 8601 with `Z` or `+00:00` and up to six fractional digits. Receipt times are server observations. All examples use synthetic data.

The [startup instructions](../README.md) configure a local administrator. Send `Authorization: Bearer <token>` on protected endpoints. The administrator uses `ISLAND_ADMIN_TOKEN`. The terminal uses the credential returned once during provisioning. Each terminal credential is bound to one enrollment. The server stores only a digest of the terminal credential. Keep credentials out of source control and URLs.

## Routes

| Method | Path under /api/v1 | Access | Success |
| --- | --- | --- | --- |
| GET | /health | Public | 200 |
| POST | /demo/initialize | Admin | 200 |
| POST | /demo/last-seat/initialize | Admin | 200 |
| POST | /demo/{datasetId}/reset | Admin | 200 |
| POST | /datasets/{datasetId}/business-events | Admin | 201 |
| POST | /datasets/{datasetId}/terminals | Admin | 201 |
| POST | /datasets/{datasetId}/terminals/{terminalId}/grants | Admin | 201 or 200 on retry |
| POST | /datasets/{datasetId}/terminals/{terminalId}/provision | Admin | 201 |
| POST | /datasets/{datasetId}/terminals/{terminalId}/recovery | Admin | 200 |
| POST | /sync | Terminal | 200 with per-item receipts |
| POST | /terminals/{terminalId}/activate | Terminal | 200 once per enrollment |
| POST | /terminals/{terminalId}/heartbeat | Terminal | 204 |
| PUT | /terminals/{terminalId}/incidents/{incidentId} | Terminal | 204 |
| GET | /datasets/{datasetId}/command-center | Admin | 200 |
| GET | /datasets/{datasetId}/recovery | Admin | 200 |
| POST | /operator/session | Operator code | 204 |
| DELETE | /operator/session | Session cookie | 204 |
| GET | /operator/datasets/{datasetId}/command-center | Operator | 200 |
| GET | /operator/datasets/{datasetId}/recovery | Operator | 200 |
| POST | /operator/last-seat/initialize | Operator | 200 |
| POST | /operator/last-seat/reset | Operator | 200 |

## Local operator access

Set a separate `ISLAND_OPERATOR_CODE` in the backend process. Sign in with `POST /operator/session` and a JSON object containing the single string field `code`. The server sets a host-only HttpOnly SameSite Strict cookie scoped to `/api/v1/operator`. The session lasts eight hours in the issuing process. Missing or expired sessions receive 401. An incorrect code receives 403. A missing code or one identical to the administrator token disables operator login with 503.

The two operator report routes return the same snapshots as their administrative counterparts. Both now include `terminals` with nullable `activatedAt`, `lastSynchronizedAt` and `recoveryRequestedAt`. The sync timestamp is the most recent actual sync batch contact. Heartbeats and manifest imports do not set it. Report timestamps and freshness describe the server's latest observations.

The operator Last Seat routes return `datasetId`, `businessEventId`, `allocationGeneration` and `authorizedTerminal`. Initialization preserves an existing generation. Reset uses the same explicit confirmation and generation check as admin reset. Use only the event ID and generation when provisioning. The operator cookie grants no enrollment, grant issuance or arbitrary dataset reset permissions. See the [demo guide](PHASE_06_INTEGRATION.md).

## Health

`GET /health` returns an uncached process reachability probe.

```json
{"status":"ok"}
```

## Demonstration initialization and reset

`POST /demo/initialize` takes no body. It creates missing demos and returns current event scopes. Repeating it preserves existing bookings and credentials. The server generates new event and enrollment IDs. Use actual returned values throughout the workflow.

```json
{
  "datasets":[
    {"datasetId":"branches","businessEventId":"event-branches-1","allocationGeneration":1},
    {"datasetId":"two-terminals","businessEventId":"event-demo-1","allocationGeneration":1}
  ]
}
```

The `branches` dataset assigns 34, 33 and 33 rights to terminals `amman`, `irbid` and `aqaba`. The `two-terminals` dataset assigns six to A in Amman and four to B in Irbid. Both use a synthetic booking value of 12,500 fils.

`POST /demo/last-seat/initialize` takes no body and returns a single scope with `datasetId: "last-seat"`. This independent demo imports 31 confirmed reservations and assigns the last right to A. For a new generation use `POST /demo/last-seat/reset`. The optional `authorizedTerminal` selects A or B and defaults to A. See the [demo guide](LAST_SEAT_DEMO.md).

```json
{"confirm":"RESET_DEMO","expectedGeneration":1,"authorizedTerminal":"B"}
```

`POST /demo/two-terminals/reset` requires the exact confirmation and current generation.

```json
{"confirm":"RESET_DEMO","expectedGeneration":1}
```

```json
{"datasetId":"two-terminals","businessEventId":"event-demo-2","allocationGeneration":2}
```

The reset retires only the selected demo generation. A repeated reset with the same expected generation returns 409. Old enrollments return 409 `stale_generation` on terminal requests. Preserve old queues for review. Start fresh profiles with newly provisioned identities. The other demo and custom datasets retain their data.

## Custom synthetic event and registration

`POST /datasets/workshop/business-events` creates one synthetic event in a new dataset. Use a unique dataset ID outside the reserved demo names. Capacity is 0–100,000 and the optional unit value defaults to zero. The price limit is 90,071,992,547 fils. Supply 1–100 unique branches.

```json
{"capacity":8,"bookingValueMinor":3050,"branches":[{"id":"amman","name":"Amman"}]}
```

```json
{"datasetId":"workshop","businessEventId":"event-workshop-1","allocationGeneration":1}
```

`POST /datasets/workshop/terminals` registers a unique terminal within the event.

```json
{"businessEventId":"event-workshop-1","allocationGeneration":1,"terminalId":"T","branchId":"amman"}
```

```json
{
  "businessEventId":"event-workshop-1","allocationGeneration":1,
  "identity":{"datasetId":"workshop","branchId":"amman","terminalId":"T","provisioningId":"enrollment-t"},
  "registeredAt":"2026-12-28T09:00:00.000000Z"
}
```

## Grant issuance

`POST /datasets/workshop/terminals/T/grants` requires a unique `Idempotency-Key` header. The server reserves the entire count or returns 409. A matching retry returns 200 with the original grant ID and right IDs. The historical record includes a current `consumedRightIds` list. A reused key with different input returns 409. Grant records are for administrative delivery to the assigned device. Preserve the applied grant ID and spent rights locally.

```json
{"businessEventId":"event-workshop-1","allocationGeneration":1,"count":2}
```

```json
{
  "businessEventId":"event-workshop-1","allocationGeneration":1,
  "grantId":"grant-t","issuedAt":"2026-12-28T09:01:00.000000Z",
  "identity":{"datasetId":"workshop","branchId":"amman","terminalId":"T","provisioningId":"enrollment-t"},
  "rightIds":["R01","R02"],"consumedRightIds":[]
}
```

## Provisioning and lost local state

`POST /datasets/two-terminals/terminals/A/provision` delivers the initial enrollment once. Seeded terminals already have grants. A custom terminal needs at least one grant before provisioning. The response uses `Cache-Control: no-store`. Transfer it securely to the intended device. The credential below is a redacted placeholder.

```json
{"businessEventId":"event-demo-1","allocationGeneration":1}
```

```json
{
  "businessEventId":"event-demo-1","allocationGeneration":1,
  "identity":{"datasetId":"two-terminals","branchId":"amman","terminalId":"A","provisioningId":"enrollment-a"},
  "credential":"<redacted>","provisionedAt":"2026-12-28T09:02:00.000000Z","bookingValueMinor":12500,
  "grants":[{
    "businessEventId":"event-demo-1","allocationGeneration":1,
    "grantId":"grant-a","issuedAt":"2026-12-28T09:00:00.000000Z",
    "identity":{"datasetId":"two-terminals","branchId":"amman","terminalId":"A","provisioningId":"enrollment-a"},
    "rightIds":["R01","R02","R03","R04","R05","R06"],"consumedRightIds":[]
  }]
}
```

A second provisioning attempt returns 409 `recovery_required`. If local state or the original response is lost, stop bookings and ask the operator to place the terminal on hold using `POST /datasets/two-terminals/terminals/A/recovery`.

```json
{"businessEventId":"event-demo-1","allocationGeneration":1,"reason":"local_state_lost"}
```

The hold is repeatable and blocks terminal writes and further grants. Outstanding allocations remain reserved. Recovery requires administrative reconciliation. There is currently no automated reissue or release.

### Browser activation

The terminal imports the operator's one-time enrollment and authenticates with the terminal credential. `POST /terminals/A/activate` verifies the full identity and scope, then locks activation to this enrollment. An identical second claim returns 409 `recovery_required`. The response is uncached and contains the verified grants, identity, scope, timestamps, value, `lastSequence`, `inventory` and nullable `flight`. The credential stays with the original enrollment. Use the starting sequence from activation for the first local operation.

```json
{
  "businessEventId":"event-demo-1","allocationGeneration":1,
  "identity":{"datasetId":"two-terminals","branchId":"amman","terminalId":"A","provisioningId":"enrollment-a"}
}
```

The inventory contains all right IDs and display labels. A booked flag describes accepted history at activation. A false flag on an unassigned right conveys no permission. The flight manifest accounts for the initial 15 and 16 sequences at A and B respectively. Those bookings are already consumed and stay outside the local outbox.

## Batch synchronization

`POST /sync` accepts 1–100 items. Use a single item for an individual acknowledgement. The authenticated terminal must match all four identity fields. Include a globally unique event ID, terminal-local sequence beginning at 1, original UTC timestamp, nullable incident ID, outcome, right ID or null, event scope and payload version 1. A confirmation must use an assigned, unspent right. A waitlist must carry a null right.

This example retries sequence 6 and submits sequence 7 after sequences 1–6 were previously accepted.

```json
{
  "identity":{"datasetId":"two-terminals","branchId":"amman","terminalId":"A","provisioningId":"enrollment-a"},
  "events":[
    {"eventId":"e6","sequence":6,"occurredAt":"2026-12-28T10:05:00Z","incidentId":"incident-a","outcome":"confirmed","rightId":"R06","businessEventId":"event-demo-1","allocationGeneration":1,"payloadVersion":1},
    {"eventId":"e7","sequence":7,"occurredAt":"2026-12-28T10:06:00Z","incidentId":"incident-a","outcome":"waitlisted","rightId":null,"businessEventId":"event-demo-1","allocationGeneration":1,"payloadVersion":1}
  ]
}
```

```json
{
  "batchId":2,"receivedAt":"2026-12-28T10:10:01.000000Z",
  "receipts":[
    {"eventId":"e6","status":"duplicate","decidedAt":"2026-12-28T10:09:00.000000Z"},
    {"eventId":"e7","status":"accepted","decidedAt":"2026-12-28T10:10:01.000000Z"}
  ]
}
```

The server returns receipts in submission order. `receivedAt` describes the current batch. `decidedAt` preserves the first decision time for identical retries. A malformed item may have a null event ID. Correlate by position and verify IDs when present. A valid batch can contain all four outcomes.

Phase 05 adds optional `requestedRightId` to a version 1 event. Use it to preserve specific requests, including waitlists. The server rejects an unknown target with `unknown_requested_right` and a substituted confirmation with `requested_right_mismatch`. The owner check still applies. Passenger display names stay local.

```json
{"eventId":"request-b-17","sequence":17,"occurredAt":"2026-12-28T10:05:00Z","incidentId":null,"outcome":"waitlisted","rightId":null,"requestedRightId":"R23","businessEventId":"event-flight-1","allocationGeneration":1,"payloadVersion":1}
```

| Status | Client action |
| --- | --- |
| accepted | Commit the acknowledgement locally. |
| duplicate | Treat the original operation as synced. The server applies no second effect. |
| rejected | Preserve the item and reason for review. Keep the right spent locally. |
| retryable | Keep pending. Resolve the earlier sequence and resend the original payload. |

```json
{"eventId":"e8","status":"rejected","reason":"right_not_owned","decidedAt":"2026-12-28T10:11:00.000000Z"}
```

```json
{"eventId":"e10","status":"retryable","reason":"sequence_gap","decidedAt":"2026-12-28T10:11:00.000000Z"}
```

The server binds an event ID to its first payload and enrollment, ignoring JSON object key order. A changed payload or enrollment yields `operation_conflict`. An identical permanent rejection repeats its reason. Permanent validation failures at the next sequence consume that slot so later valid requests can proceed. A wrong business event, ID conflict or invalid sequence cannot advance the new enrollment's cursor. Gaps stay retryable. Use the original sequence and event ID on retry. An HTTP failure leaves acknowledgement uncertain. Resend the same batch after a timeout or 503.

Other rejection reasons include `invalid_event_id`, `invalid_sequence`, `invalid_event`, `invalid_generation`, `wrong_business_event`, `sequence_conflict`, `right_consumed`, `missing_right` and `waitlist_with_right`.

## Heartbeat and incidents

`POST /terminals/A/heartbeat` records the client's measured pending count and returns 204. `PUT /terminals/A/incidents/incident-a` records client timing separately and returns 204. Use a null recovery time while open. An identical report is safe to repeat. A closed incident cannot be reopened or changed.

```json
{"pending":0}
```

```json
{"startedAt":"2026-12-28T10:00:00Z","recoveredAt":"2026-12-28T10:10:00Z"}
```

## Command Center and recovery

`GET /datasets/two-terminals/command-center` returns an uncached snapshot. Top-level `allocated` counts assigned, unconsumed rights. The invariant is capacity = available + allocated + confirmed. Terminal counts are based on the accepted ledger. The last successful heartbeat or sync determines freshness. Before contact use unknown. After 30 seconds without contact or on recovery hold use stale. Return pending only for a current heartbeat that is the latest contact. Health probes never update terminal presence.

Example snapshot excerpt before either terminal connects.

```json
{
  "datasetId":"two-terminals","businessEventId":"event-demo-1","allocationGeneration":1,
  "asOf":"2026-12-28T09:00:00.000000Z","serverStatus":"ok",
  "capacity":10,"available":0,"allocated":10,"requests":0,"confirmed":0,"waitlisted":0,
  "bookingValueMinor":12500,"processedValueMinor":0,"waitlistedValueMinor":0,
  "terminals":[
    {"terminalId":"A","branchId":"amman","lastSeenAt":null,"freshness":"unknown","allocated":6,"confirmed":0,"waitlisted":0,"pending":null},
    {"terminalId":"B","branchId":"irbid","lastSeenAt":null,"freshness":"unknown","allocated":4,"confirmed":0,"waitlisted":0,"pending":null}
  ],
  "activity":[],"incidents":[],"syncActivity":[],"audit":[]
}
```

Terminal records also carry registration, provisioning and recovery hold timestamps. Recent activity, audit and sync summaries each show up to 50 entries. Reported incidents include the complete accepted timeline for that terminal and incident. An unreported incident's events still appear in the recovery timeline.

`GET /datasets/two-terminals/recovery` returns the current generation's full accepted timeline, batch summaries with receipts, incidents and cumulative attempt counts. Example totals excerpt after one delivery and two retries per terminal.

```json
{
  "requests":14,"confirmed":10,"waitlisted":4,"accepted":14,"duplicate":28,"rejected":0,"retryable":0,
  "bookingValueMinor":12500,"processedValueMinor":125000,"waitlistedValueMinor":50000
}
```

Only accepted bookings contribute to value. Waitlist value is potential future business. Timeline entries carry `terminalId`, `event` and server `receivedAt`. Replay by sequence within each terminal. Client timestamps and receipt order cannot establish exact global ordering or outage duration.

## Errors and migration

Request-level errors include 401 for missing credentials, 403 for an unauthorized role or identity, 404 for unknown resources, 409 for conflicts, 422 for invalid envelopes and 503 for unavailable storage or disabled administration. A failed transaction produces no business effects.

```json
{"detail":{"code":"insufficient_capacity","message":"Only 2 rights are centrally available."}}
```

The [TypeScript contracts](../frontend/src/types/domain.ts) retain `TerminalIdentity` and the original routes. Phase 05 implements the following wire changes.

- Add `businessEventId: string` and `allocationGeneration: number` to grant requests, grant responses and every `BookingEvent`. Include `payloadVersion: 1` on events. Use values from the persisted enrollment. Keep `identity` limited to its original four fields.
- Extend `Grant` with `issuedAt` and `consumedRightIds`. Add a one-time enrollment response containing the identity, credential, scope, provisioned time, unit value and grants. Preserve the original grant ID as a permanent local deduplication key.
- Extend `SyncResult` with `batchId` and receipts with `decidedAt`, `retryable` and nullable IDs for malformed entries. Preserve ordered correlation. Add the command center and recovery fields shown above.
- An older queue without scope requires operator review. Never attach a new generation to old operations. The [handoff](HANDOFF.md) outlines the integration sequence.
