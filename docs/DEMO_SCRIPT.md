# Demonstration script

Use isolated synthetic datasets. The [Phase 02 report](progress/02-core-engine.md) records actual engine results for all five presets. The following script describes the intended interactive demonstration. Sections 1 and 2 use `unexpectedRush` and `wrongPrediction`. Section 3 requires future live terminals. Its `twoTerminals` preset models the same demand in memory.

## 1. Before the outage

Open Business Crash Test. Choose 100 rights, three branches, 60 minutes and a fixed seed. Use the following inputs in Amman, Irbid, Aqaba order.

| Branch | Current | Forecast per hour | Observed requests | Holdout requests |
| --- | ---: | ---: | ---: | ---: |
| Amman | 34 | 60 | 60 | 25 |
| Irbid | 33 | 30 | 30 | 25 |
| Aqaba | 33 | 10 | 10 | 50 |

Test the current allocation. Explain the 60%, 30%, 10% forecast weights. Apply the recommended 60, 30, 10 allocation to the simulation and compare using the same requests. Show the additional 26 completions and the change in estimated value at the selected synthetic unit price.

## 2. Unexpected demand

Keep the forecast and both plans. Switch observed requests to the holdout column. Use one new stream for both comparisons. Aqaba now needs 50 rights. Its recommendation covers only 10. Show the drop in fulfillment and the spare rights in the other branches.

| Run | Plan | Completed by branch | Completed | Waitlisted | Unused | Fulfillment |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Baseline | Current | 34, 30, 10 | 74 | 26 | 26 | 74% |
| Baseline | Recommended | 60, 30, 10 | 100 | 0 | 0 | 100% |
| Holdout | Current | 25, 25, 33 | 83 | 17 | 17 | 83% |
| Holdout | Recommended | 25, 25, 10 | 60 | 40 | 40 | 60% |

Verify the central ledger is identical before and after the simulations.

## 3. During and after the outage

1. Seed the separate 10-right dataset. Provision A with six unique IDs and B with four in separate browser profiles. Load the production shell and wait for the service worker. Keep Command Center connected in a third profile.
2. Disconnect both terminal profiles from the network. Observe actual failed probes. Submit seven requests on each terminal. Refresh offline partway through. Verify remaining rights, spent IDs and pending counts survive.
3. A must show six confirmations and one waitlist. B must show four confirmations and three waitlists. Each has seven pending events and zero remaining rights. Command Center shows stale or unknown observations.
4. Restore connectivity and observe automatic sync. Retry an identical batch after losing its response. Inspect the receipts, activity and incident replay. Verify 14 distinct events, 10 confirmed, four waitlisted, 10 distinct consumed IDs, zero oversold and zero duplicate bookings. Both queues must drain.
