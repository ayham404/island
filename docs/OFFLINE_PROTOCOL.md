# Offline protocol

Phase 01 checks /api/v1/health immediately and every 10 seconds with a three-second timeout. A network error, bad HTTP status or invalid body means unavailable. The production service worker precaches the shell and excludes API navigation from fallback. Health checks go to the network. Use a production build for offline testing.

## Provisioning and operation

Future terminal setup requires an explicit online enrollment in a fresh profile. Store the identity, grant ID and unique rights in one IndexedDB transaction. Require persistent storage for the demo and check that the shell is ready. Record each applied grant ID permanently. Replaying the same grant is a no-op. Reject identity changes and overlapping grants. Never issue a fresh grant on app startup.

On reload, open the existing Dexie database. An absent, incomplete or unreadable store blocks bookings. Require administrative investigation and a new explicit provisioning decision. Preserve outstanding central allocations. A failed local transaction must leave both the balance and the queue unchanged.

For each request, atomically advance the terminal sequence, select and spend a right if available, and store the event and pending state. Use a UUID for each event. Keep the original payload immutable, including the business event, allocation generation and payload version. Estimate minutes remaining from unspent rights divided by a measured recent request rate. Show unknown when the rate is unavailable or zero. Show zero when exhausted.

## Recovery

Open an incident on the first failed backend request and persist its UUID and start time. Reuse it across refreshes. Tag operations during the outage. On startup, a successful probe, or a new online operation, attempt delivery of the oldest pending events. Browser online events can trigger a probe. Only actual responses establish reachability.

Send one ordered batch of up to 100 events per terminal at a time. Retry timeouts, lost replies and transient server failures with capped exponential backoff. Preserve event IDs, payloads and sequence numbers. Apply receipts in a local transaction. Mark accepted and duplicate events synced. Preserve rejections with their reason for review. Keep retryable gaps and unacknowledged events pending. Stop sending on a stale generation or recovery hold. Never credit a rejected confirmation back to the balance automatically.

Persist incident start and recovery metadata until acknowledged, including outages with no bookings. Close the incident when connectivity returns and report unresolved events separately. Derive the timeline from recorded events ordered by terminal sequence. Include actual start, recovery, request outcomes and receipt times. Distinguish device times from server times. See [API contract](API_CONTRACT.md) for transport details.
