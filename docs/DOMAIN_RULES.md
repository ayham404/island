# Domain rules

The MVP trusts registered, provisioned devices with persistent local storage. A compromised or cloned client can make conflicting offline promises. The server checks each event independently and accepts at most one consumption per right. A browser profile is one device. Give each terminal a separate profile.

## Rights and accounting

Seed exactly one immutable ID per unit of capacity, scoped to the dataset. A right is centrally available, allocated to exactly one terminal, or consumed by exactly one confirmed event. Consumed is final. At the server's last accepted state:

`capacity = available + allocated (unconsumed) + confirmed`

Waitlisted requests consume zero rights. A pending local confirmation still appears allocated at the server until accepted. Show local and central snapshots with their own timestamps. A disconnected device may have unknown pending operations. Never fill gaps with invented counts.

Use a single transaction for each grant. Select only centrally available IDs, verify the full requested count and conditionally assign them to the registered terminal. Roll back the whole request on shortage or conflict. Serialize SQLite writers and enforce unique grant, event and consumed-right identifiers in the database. Allocation never expires on disconnect. There is no automatic transfer or last-write-wins resolution.

A live allocation change may issue available rights. Moving existing rights requires a separate connected handoff where the previous owner durably retires the unused rights, drains outstanding operations and acknowledges release before the server can reassign them. Defer transfers until that protocol exists. A recommendation alone grants no permission.

## One request

Choose the first unspent right in stable ID order. Confirm with that ID and mark it spent in the same transaction as the booking event and outbox entry. With no right, record a waitlisted event with a null right. Display success only after commit. Concurrent tabs must serialize the read and write. Simulation uses the same decision on disposable rights.

Keep the terminal's grant history and spent IDs across refreshes. Losing the database disables bookings until explicit administrative recovery. Never repopulate a missing database from a cached allocation or the server's last-known count.

## Server acceptance

Authenticate the provisioned terminal, validate dataset, branch and provisioning identity, and validate event shape. For a previously recorded event ID, return duplicate only for an identical event from the same terminal. Reject altered payloads. Check sequence and ownership for new events. A confirmation must atomically consume a still-allocated right belonging to this terminal. A waitlist must carry no right. Persist the receipt and effect together. Clock timestamps describe the timeline and never decide ownership.
