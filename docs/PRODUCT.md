# ISLAND

**Business Never Stops.** BusinessTech · 24–48 hour hackathon · Owner Ayham

A fictional reservation business sells places in a shared limited-capacity service. Amman, Irbid and Aqaba share 100 unique booking rights. Each confirmed request uses one right. A second, isolated dataset has 10 rights split between terminals A and B. Transferring an unused right changes permission to book a place. All names, events and booking values are synthetic. Exclude payments and financial transactions.

## Before the outage

**Command Center** shows the live central server probe, registered terminals and interactive topology. Show capacity, central availability, allocated rights, confirmed bookings, pending operations, waitlisted requests, last contact, recent activity and recovery reports. Label every disconnected terminal's last-known data with its timestamp and freshness. Treat missing information as unknown.

**Business Crash Test** lets an operator vary capacity, branch count, per-branch allocation and demand, outage duration, demand assumptions and strategies. Compare completed and waitlisted requests, unused allocated rights, fulfillment and estimated value processed on the same deterministic request stream. Run a holdout with different observed demand. Keep experiments isolated from business data.

**Smart Allocation** explains normalized forecast weights and integer rounding. Compare the current and recommended plans, apply the recommendation to a simulation and rerun it. Show when a forecast miss makes the recommendation worse. Actual grants use central availability and explicit connected handoffs only.

## During the outage

**Business Terminal** displays its registered identity, assigned rights, remaining capacity, estimated operating time, connectivity, recent operations and pending sync count. A single booking action confirms with a unique right or records a waitlist entry when exhausted.

**Island Mode** starts when real backend requests fail. A provisioned terminal continues using persistent local rights and records operations in IndexedDB. After the first successful cache and provisioning, an offline refresh must preserve the balance and queue.

## After the outage

**Recovery** retries pending operations automatically, checks ownership and deduplicates delivery. Show the actual receipts and any unresolved items. Summarize each incident and replay the recorded timeline. Use the same consumption rule in the test and the terminal so operators can learn from the outage and prepare again.

The [demo script](DEMO_SCRIPT.md) covers the business journey. The [Phase 02 report](progress/02-core-engine.md) records the five engine presets and their results.
