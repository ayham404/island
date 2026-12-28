# Business Crash Test

Use the types in `frontend/src/types/simulation.ts`. A unique, nonempty branch ID per branch defines the keys of all inputs. The branch count is the number of keys. Reject mismatched keys, negative or nonfinite values, unsafe arithmetic, fractional counts or capacity, nonpositive duration and allocations above capacity. Require whole minutes, a safe integer seed, and synthetic booking values in integer minor units. Forecast rates may be fractional. A zero capacity is valid.

## Recommend from forecast only

1. For each branch, divide hourly forecast demand by total forecast demand. If all rates are zero, use equal weights. Display these weights and the rounding decision.
2. Multiply each weight by capacity. Assign the integer floor. Distribute leftover units to the largest fractional remainders, breaking ties by ascending branch ID using code-unit order. Use exact decimal ratios for ties and enforce the capacity invariant. When rights are scarce, some branches receive zero.
3. Return a full plan. Recommendations use only `Forecast`. Observations, current allocations and results are excluded. A proposed plan can be applied to a new simulation. Live allocations remain governed by [domain rules](DOMAIN_RULES.md).

## Compare

The observed counts cover the entire outage. For a forecast-based run, derive them from hourly rates × minutes / 60, rounding to the nearest whole request with halves rounded up. For a holdout, supply independent counts. Generate one request per observed booking, in ascending branch ID order before shuffling. Use a documented seeded Fisher–Yates shuffle with a fixed 32-bit generator. Assign the request at zero-based index i to minute floor(i × duration / total requests). Preserve this ordered stream for every plan and replay.

For each plan, create fresh synthetic rights and use the terminal's one-request rule. Keep a separate balance per branch. A branch with no rights waitlists the request even when another branch has spare capacity. Include partial plans and manual alternatives. Unallocated central capacity stays outside the simulation balances.

- Completed = number of consumed rights. Waitlisted = total requests − completed.
- Unused = sum of remaining allocated rights. Fulfillment = completed / requests × 100, or null for no requests.
- Estimated booking value processed = completed × bookingValueMinor. Format only at display time.

Use pure functions without API, clock, IndexedDB or server writes. Changing only the plan must leave the request sequence identical. The [demo script](DEMO_SCRIPT.md) gives test fixtures and expected results.
