# API contract

Use same-origin /api/v1 with JSON, camelCase fields, opaque string IDs and UTC ISO 8601 timestamps. Counts are nonnegative safe integers. The only implemented operation is health. The other routes are the shared design for the next phases. See [service types](../frontend/src/types/services.ts) and [domain types](../frontend/src/types/domain.ts).

## GET /api/v1/health

Returns 200 with Cache-Control set to no-store. This is a process reachability probe.

```json
{"status":"ok"}
```

## POST /api/v1/datasets/{datasetId}/terminals/{terminalId}/grants

Admin-only issuance to a registered terminal. Use an Idempotency-Key header unique to the grant request. A retry with the same key and body returns the original grant. Reject reuse with a different body. Require a positive count and enough central availability. A new terminal receives a provisioning identity on enrollment. Deliver the grant to that terminal only. Provisioning IDs identify an enrollment. Use a separate credential bound to the registered terminal for subsequent requests.

Example request for two-terminals and A.

```json
{"count":6}
```

201 response for a new grant, 200 for an identical retry.

```json
{
  "grantId":"grant-1",
  "identity":{"datasetId":"two-terminals","branchId":"amman","terminalId":"A","provisioningId":"enrollment-a"},
  "rightIds":["R01","R02","R03","R04","R05","R06"]
}
```

## POST /api/v1/sync

Send the terminal credential and the batch. Each event represents one request. Sequence starts at 1 and increases by one per committed request. The example shows the final two events of a seven-request incident. In this example the server already recorded sequences 1 through 6.

```json
{
  "identity":{"datasetId":"two-terminals","branchId":"amman","terminalId":"A","provisioningId":"enrollment-a"},
  "events":[
    {"eventId":"f291049b-b8e9-4a88-a662-a0db96c2ce36","sequence":6,"occurredAt":"2026-12-28T10:05:00Z","incidentId":"incident-a","outcome":"confirmed","rightId":"R06"},
    {"eventId":"3a25519a-e48e-4359-82cd-718c65f58cfd","sequence":7,"occurredAt":"2026-12-28T10:06:00Z","incidentId":"incident-a","outcome":"waitlisted","rightId":null}
  ]
}
```

200 returns one receipt per event in input order. Validate the envelope before processing. Apply event effects and persist decisions transactionally. An exact retry of an accepted event returns duplicate. Repeat an earlier rejection with its original reason. Reject ownership conflicts, reused rights, event ID collisions and sequence conflicts. Retain rejected events for review. A gap requires resolving the earlier sequence before proceeding.

```json
{
  "receivedAt":"2026-12-28T10:10:01Z",
  "receipts":[
    {"eventId":"f291049b-b8e9-4a88-a662-a0db96c2ce36","status":"duplicate"},
    {"eventId":"3a25519a-e48e-4359-82cd-718c65f58cfd","status":"accepted"}
  ]
}
```

A rejected receipt has the following shape.

```json
{"eventId":"dbc2f488-8d4b-4cda-a2cf-219404a69519","status":"rejected","reason":"right_not_owned"}
```

## PUT /api/v1/terminals/{terminalId}/incidents/{incidentId}

Use the terminal credential to report incident timing independently of booking events. Retrying the same metadata is safe. Allow an open incident to close once. Reject conflicting timestamps. Return 204 after commit. The authenticated enrollment scopes the dataset.

```json
{"startedAt":"2026-12-28T10:00:00Z","recoveredAt":"2026-12-28T10:10:00Z"}
```

## POST /api/v1/terminals/{terminalId}/heartbeat

Report the actual local pending count after provisioning and during successful probes. Use the terminal credential. Record server receipt time and return 204. A health request alone cannot update terminal presence.

```json
{"pending":0}
```

## GET /api/v1/datasets/{datasetId}/command-center

Admin snapshot. For the topology use a server node with one link per terminal. Last contact is the server time of the last authenticated heartbeat or sync. Mark a terminal stale after 30 seconds without contact and unknown before its first contact. Pending is null without a current heartbeat. Show accepted counts as of the snapshot. Order recent activity by server receipt time and incident timelines by terminal sequence.

Example 200 for a newly seeded dataset before either device connects.

```json
{
  "datasetId":"two-terminals",
  "asOf":"2026-12-28T09:00:00Z",
  "capacity":10,
  "available":0,
  "terminals":[
    {"terminalId":"A","branchId":"amman","lastSeenAt":null,"freshness":"unknown","allocated":6,"confirmed":0,"waitlisted":0,"pending":null},
    {"terminalId":"B","branchId":"irbid","lastSeenAt":null,"freshness":"unknown","allocated":4,"confirmed":0,"waitlisted":0,"pending":null}
  ],
  "activity":[],
  "incidents":[]
}
```

Each activity item includes terminalId, event and receivedAt. An incident report includes terminalId, incidentId, startedAt, nullable recoveredAt, confirmed, waitlisted and a timeline of activity items. Include all recorded incident events in replay even when recent activity is truncated.

## Errors

Use 401 for missing credentials, 403 for wrong roles or identity, 404 for unknown resources, 409 for state conflicts and 422 for invalid inputs. Request-level failure leaves the outbox intact. Example 409.

```json
{"detail":{"code":"insufficient_capacity","message":"Only 2 rights are centrally available."}}
```
