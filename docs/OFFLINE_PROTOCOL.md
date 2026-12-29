# Offline protocol

The [terminal services](../frontend/src/services/terminal.ts) operate independently of React. Use a production build with a controlling service worker for offline refresh. The worker precaches HTML, CSS, JavaScript, local fonts, icons and the standalone terminal module. Its stable URL receives a content revision. API requests go to the network. Offline operation requires a successful initial enrollment and retained browser storage.

## Enrollment and recovery

One origin in one browser profile holds one terminal. The operator registers, grants and provisions once using an admin credential outside the client. The client receives a terminal enrollment, validates its shape and checks live health. A non-secret provisioning marker is written to localStorage before one-time server activation. The terminal credential authenticates the activation, which returns the verified scope, grants, catalog and starting sequence. Compare those values with the original enrollment before storing anything.

Dexie schema version 1 owns the IndexedDB database `island-terminal`. One transaction stores the verified profile, rights and provisioning event. A missing marker, missing local records or interrupted activation requires recovery. A completely wiped profile looks new, but the original server enrollment cannot activate again. Never reissue a grant from a cached balance or assign a new identity at startup. Ask the operator to place the enrollment on hold and reconcile outstanding transactions.

| Store | Purpose |
| --- | --- |
| profiles | Identity, terminal credential, scope, activation, grant IDs, starting and current sequences, contact time, active incident, errors and last sync progress |
| rights | Inventory labels, booked-at-activation flags, local grant ID and local consumption ID |
| operations | Immutable event, local passenger display name, delivery status, batch ID, authoritative receipt and server time |
| timeline | Local ordered operational events with device times and server receipt times where relevant |
| incidents | Client-reported outage start, recovery and reporting status |

The outbox is the pending index on operations, ordered by sequence. There is one record per operation. The database stores no admin credential. Browser storage is origin-scoped. The application requests persistent storage, but retention depends on browser policy and user actions. Inspect `storagePersistent` separately from shell and database availability. Preserve schema versions and migrate existing data explicitly during updates.

## Booking

The same Dexie read-write transaction validates the profile, checks the ledger and existing operation ID, selects a right, calls the Phase 02 `decideBooking` rule and records consumption, sequence, pending operation and timeline. This is the path both online and offline. IndexedDB orders competing transactions across tabs. A failed write aborts the entire booking. Return success only after commit.

A generic request takes the first locally available right in ID order. A specific request checks the requested ID only. Unknown IDs are invalid. A known unavailable target becomes waitlisted with `requestedRightId` preserved and `rightId` null. A repeated operation with the same target and passenger returns the original result. Reusing an operation ID with different input raises a conflict. The original event ID, scope, generation, version, time and sequence are immutable.

The local profile records the original grant IDs and initial sequence. Check the assigned count, starting booked rights, sequence continuity and consumed IDs against the operations on each booking. An incomplete ledger blocks new bookings. Keep a rejected confirmation spent until operator review. The server independently enforces ownership. A compromised or cloned device can still make conflicting local promises.

## Monitoring and recovery

A live health probe uses a three-second timeout and bypasses caches. An authenticated heartbeat supplies the observed pending count. Browser network events trigger checks but cannot establish reachability alone. A failed backend probe opens a persistent incident. A first ambiguous failure reports uncertainty; repeated failure or corroborating browser disconnection reports offline. Successful contact closes the incident, and the client reports timing independently of bookings.

The monitor runs on startup, on new online bookings, on browser connectivity events and every ten seconds while active. Temporary failures back off from one second to a maximum of 30 seconds. The sender uses an exclusive Web Lock to coordinate tabs and sends no more than 100 operations per batch. A closed browser does not run the sender. A reopened profile resumes pending operations.

Correlate every receipt by position and event ID before writing any status. A valid accepted or duplicate acknowledgement marks the entry synced. Permanent rejections remain visible. Retryable items stay pending. A malformed or lost response leaves the batch pending. A retry sends the original events. Persist decisions, progress and timeline in one transaction. A stale generation or rejected credential blocks sending and further bookings.

Recovery reports distinguish client event time, server decision time and batch arrival time. Replay in local sequence order. The device cannot establish exact ordering across other devices. See the [API contract](API_CONTRACT.md) and [frontend guide](PHASE_05_FRONTEND_INTEGRATION.md).
