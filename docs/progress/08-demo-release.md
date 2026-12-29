# Phase 08 · Final hackathon release

Branch `codex/phase-08-demo-release` starts at `f061cf1` from `claude/phase-07-integration`. The branch contains all of `origin/main` at `d58ba86`, Phase 06 `eb2c116` and Phase 07 `9822ac5`. PRs #6 and #7 were open at preparation. This consolidated branch includes both. Review it as one change against main. The two earlier PRs need no separate merge.

## Integration and results

- The baseline passed 48 Pytest, 159 Vitest and 59 Playwright tests before edits. The integrated terminal, operator, Black Box, survival, connectivity, sync and booking services remain in use. The readiness and rescue sources call the shared strategy and transfer services. The interactive flight preview and live terminal retain separate state.
- The [guided story](../PRESENTATION_STORY.md) uses original vector desks, the existing seat map, the island fields and a single animated permission ticket. The 13 scenes hold their results. The short cut omits three scenes. The previous ten-scene tour remains at `/present?classic` and retains its browser tests. The refreshed recovery label depends on the recorded totals.
- The [launcher](../../scripts/demo.py) serves the prepared shell on loopback with a separate optional FastAPI process. Windows preparation and live access are covered in the [final guide](../FINAL_DEMO_GUIDE.md). Local supervisor shutdown targets only its server and its own backend child.

| Check | Observed result |
| --- | --- |
| Two independent desks offline, B first | A owns 6C. B waits and A confirms. With B as owner in a fresh generation, B confirms and A waits. Each server result is 32 confirmed, one waitlisted and one 6C consumption. |
| Offline refresh and retry | Both desks retain pending operations. Reconnection drains both queues. Repeated submission preserves totals. The lost-response test reconciles a duplicate receipt with one confirmed booking. |
| Preparation | Equal split serves 74 and 83, forecast serves 100 and 60, balanced serves 80 and 80. The baseline leaves 26 waiting and 26 unused. |
| Smart Rescue | The simulation reserves and moves 20, serves 20, leaves 10 at B and creates zero tickets. Cutting the link prevents the transfer and preserves 20 waiting and 30 unused. |
| Recovery | A simulated repeat is recognized. The original split reconciles 100 unique requests, 74 confirmations, 26 waiting and zero duplicate effects. |

## Verification

- Linux under WSL, Python 3.14 and Node 24. Ruff, ESLint, strict TypeScript and production build passed. Pytest passed **50** tests. Vitest passed **159**. Chromium Playwright passed **64** including all 59 earlier checks and five guided-story checks. The existing bundler warning concerns a directive in the React compiler runtime.
- Native Windows, Python 3.13, Node 24 and Edge. The production build, lint, 159 frontend tests and 50 backend tests passed. A transient npm download failure resolved on retry. The launcher initially failed to serve the Workbox request for `/index.html`. The fix passed a new gateway regression and an Edge offline reload with all 13 scenes. Native Edge also completed the B-first two-context booking, refresh, synchronization and authenticated ledger workflow. The port 8000 fallback to 8010 and scoped shutdown passed with a separate listener still running.
- Screenshots were checked at 1366 × 768 and 1920 × 1080. The full and short silent H.264 recordings at 1366 × 768 decoded successfully. Local files live in `review/phase-08/`. They are excluded from Git.

## Limits

The guided story, Smart Rescue and the alternative allocation outcomes are simulations. Physical devices and the venue projector still need a rehearsal. Use separate retained browser profiles and the same frontend origin. Operator access expires on server restart. Offline operations require an active tab for synchronization. Keep the MP4s available if the venue laptop has a browser or projector issue.
