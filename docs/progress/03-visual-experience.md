# Phase 03 · Visual experience and interactive Crash Test

**Branch** `claude/phase-03-visual-experience` · 2026-12-29 · Base `28ae03c`

Ayham assigned this phase to Claude Code. It adds the four product pages on top of the [Phase 02 engine](02-core-engine.md). The backend, domain rules, simulation, allocation, API contract and dependencies are unchanged.

## Pages

| Route | Contents | Data |
| --- | --- | --- |
| `/dashboard` | Network of branches, outage timeline, branch table, local and central-server views | Simulation preview from the engine. Live view shows real server health and no terminals |
| `/crash-test` | Presets, editable inputs, playback, bottleneck, recommendation, replay, comparison | Engine results for the entered inputs |
| `/terminal` | Booking, simulated lost connection, survival clock, recent activity | Preview in memory. Uses the domain booking rule |
| `/recovery` | Incident timeline, event log, synchronization panel | Simulation replay. Synchronization shows no counts |

`/` opens `/dashboard`. Unknown paths show a not-found page.

## Structure

Paths are relative to `frontend/src/`.

- `app/` holds the history router, lazy pages and presentation state. The router is about one screen of code, so no routing package was added.
- `layouts/` holds the sidebar, top bar and phone navigation.
- `components/network/` draws the stage. `lattice.ts` and `layout.ts` are pure geometry. React Flow hosts the server, branches and cables.
- `features/playback/` compiles an engine timeline and plays it.
- `features/crash-test/` holds the input draft, session, narration and comparison.
- `features/command-center/`, `features/terminal/` and `features/recovery/` hold the adapters for the other pages.
- `features/connectivity/` holds the Phase 01 health probe, moved from `main.tsx` with the same behavior.
- `styles/` holds tokens, controls and stage styles. The [design system](../DESIGN_SYSTEM.md) describes them.

## Simulation integration

`CrashTestSession` parses the form, calls `simulationService.compareStrategies` once per run and keeps that result through every step. Playback, narration, charts and tables read from it. Changing an input or preset disposes playback and discards the result. Runs above 20,000 combined rights and requests are deferred by a task, so the page can show “Calculating” first.

Form errors name the field and the correction. Unallocated rights remain in reserve. Values are entered in JOD and converted to fils without floating point. The sample value is 12.500 JOD per booking and appears under Assumptions.

## Playback and animation

`compileTrack` turns `PlanResult.timeline` into typed arrays. Counts at any position come from a binary search, so seeking backward and forward gives the same state. `Playback` owns the single animation frame loop. Components subscribe to one branch or total and render when that value changes. The default run lasts about 12 seconds at 1×. Speeds are 0.5×, 1×, 2× and 4×.

Reduced motion removes the moving cells, ripples and transitions. Results and controls stay the same.

## Presentation mode and shortcuts

Presentation mode hides navigation and inputs, enlarges type and requests browser fullscreen. It still works when the browser refuses fullscreen.

| Key | Action |
| --- | --- |
| Space | Start, pause or resume |
| → | Next step |
| R | Replay |
| S | Skip to results |
| 1 to 5 | Choose a scenario |
| F, Esc | Enter or leave presentation mode |

## Verification

Windows 11, Node 26.15.1 and Python 3.14.11. The project pins Node 24, so CI is the reference for that version.

| Check | Result |
| --- | --- |
| ESLint, strict TypeScript, production build | Passed, 26 precached entries |
| Vitest | 128 passed in 10 files, including all 50 earlier tests |
| Playwright Chromium | 21 passed, including the unchanged Phase 01 health test |
| Phone, tablet, laptop and projector sizes | No sideways scrolling and no clipped branch figures |
| Offline reload | All four pages and the font loaded from the cached shell |
| 100,000 rights with 100,000 requests | Engine comparison took 393 ms in one local measurement |

The browser tests read these values from the page.

| Preset | Current → recommended |
| --- | --- |
| The Unexpected Rush | 74% → 100% |
| The Wrong Prediction | 83% → 60%, reported as a loss of 23 bookings |
| Over Capacity | 64.67% → 66.67% |
| Two Terminals, One Outage | 71.43% → 71.43% |
| Quiet Period | No demand |

The unchanged backend also passed Ruff and its Pytest test.

Screenshots are in `review/phase-03/` on the machine that ran this phase. The folder ignores itself in Git. It holds the 14 requested states, two extra states and `contact-sheet.jpg`.

## Limitations

- The terminal preview is lost on reload. It does not store, send or synchronize bookings.
- The live Command Center lists the three planned branches as not enrolled. The `GET /command-center` endpoint does not exist yet.
- Recovery replays simulations only. It has no real incidents or receipts.
- Large plans group several rights into one cell. The key states the number.
- Teal, amber and rose pass the color-blind separation and contrast checks. As large fills they fall outside the recommended lightness band, so every state also has a shape and a label.
- Testing used Chromium. Firefox, Safari and physical phones remain unchecked.

## Integration guide for the next phases

The components take plain data, so connecting services should not require visual changes.

1. **Live Command Center.** Implement `BusinessApi.commandCenter`. Pass the snapshot to `framesFromSnapshot` in `features/command-center/network.ts` and give the frames to `NetworkStage` in place of `unregisteredFrames`. The stage keys branches by terminal ID. Do not pass playback with live frames.
2. **Terminal.** Implement `TerminalService`. Replace `createPreview` and `book` in `features/terminal/preview.ts` with `snapshot()` and `confirmBooking()`. Remove the preview banner once a booking and its outbox entry commit in one IndexedDB transaction.
3. **Recovery.** Pass stored `SyncResult` values and the number of sent operations to `summarizeSync` in `features/recovery/sync.ts`. An operation without a receipt stays pending.
4. **Connectivity.** `features/connectivity/connectivity.ts` reports server health only. Terminal freshness must come from the API.

Services needed for these steps are terminal enrollment and grants, the command-center snapshot, heartbeats, batch synchronization with receipts, incident reports and durable terminal storage.

Port 8000 can be changed for development and browser tests by setting `ISLAND_API_ORIGIN`, for example `http://127.0.0.1:8010`. Start Uvicorn on the same port during development. Playwright starts its own.
