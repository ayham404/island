# Product film · `/film`

**Branch** `claude/island-final-product-film` · 2026-12-30 · Started from `cf994e7` on `codex/phase-08-demo-release`

Ayham asked Claude Code for a silent product film of under 40 seconds that the presenters play instead of opening the website during the pitch. The film covers the two capabilities of the final pitch: offline business continuity and Business Crash Test. Smart Rescue, forecasting and the Last Seat story are left out. The existing site, `/present`, `/present?classic`, the backend and the services are unchanged.

## What was added

| Path | Purpose |
| --- | --- |
| `frontend/src/pages/FilmPage.tsx` | The `/film` route. Fills the window at 16:9, autoplays from the start, holds the last frame. Space pauses or replays, R restarts, ← and → seek one second, F toggles fullscreen, `#t=12.5` opens at a moment. `?capture` exposes `window.__islandFilm.seek(seconds)` for frame-exact recording. |
| `frontend/src/features/film/` | Timeline, motion helpers, engine data, network renderer, overlay and unit tests. Every frame is a pure function of the film clock. Nothing animates by itself, so live playback and the recording match. |
| `frontend/src/styles/film.css` | Stage and typography at 1920 × 1080. Headlines 92 px, hero numbers 168 px, supporting text 38 px, labels at least 26 px. |
| `frontend/scripts/record-film.ts` | Renders each frame through Playwright, encodes once with FFmpeg, renders review stills and builds the contact sheet. |
| `frontend/e2e/film.spec.ts` | Browser checks for seeking, disclosures, no API requests, laptop scaling and the final hold. |

The app shell, health probe and terminal startup skip `/film`, as they already do for `/present`. The prepared launcher also serves `/film`.

## Story and timing

The film lasts 39.6 seconds. `timeline.ts` holds every scene and cue in one table.

| Time | Scene | What the viewer sees | Provenance label |
| --- | --- | --- | --- |
| 0.0–3.4 | Business as usual | Three branches book through the central server | Illustration · synthetic data |
| 3.4–7.0 | The internet goes down | Cables break. Without ISLAND, the branches stop and customers wait | Illustration |
| 7.0–13.6 | Island Mode | Before the outage each branch receives its own tickets. Offline, each sells only those. Amman sells out and three customers wait | Illustration |
| 13.6–17.6 | Back online | Saved operations reach the server. One is sent twice and counted once. 0 duplicate bookings | Illustration |
| 17.6–21.4 | A copy of the business | The real business shrinks to a live inset. Sample data builds a separate virtual copy | Concept preview · sample data, not a live import |
| 21.4–27.4 | Crash Test | A simulated outage on the copy. 26 customers waiting, 26 tickets unused | Simulation · results calculated by the ISLAND engine |
| 27.4–34.4 | Better preparation | The 26 unused tickets move to Amman. The same customers in the same order. 74 → 100, +26 customers served | Simulation |
| 34.4–39.6 | Brand | The islands gather into the ISLAND mark. Tagline “Crash-test your business before reality does.” | None |

## Real and simulated

| Shown in the film | Source |
| --- | --- |
| 34, 33 and 33 tickets, demand 60, 30 and 10, request order | `scenarioPresets.unexpectedRush` and `compareStrategies` |
| Every booking and waiting decision during the outage and the test | The engine timeline, decision by decision |
| 26 waiting, 26 unused, 74 → 100, +26 | `compareStrategies` baseline and recommended plans |
| 0 duplicate bookings after a repeated delivery | `processBooking` on a separate in-memory ledger, with one operation delivered twice |
| Offline booking, local storage, sync and duplicate prevention | Implemented in the prototype. The film illustrates them with synthetic data and is not a recording of `/terminal` |
| Importing business data and building a copy | Concept preview. No import exists |

The film never adds the 26 rescued customers of Smart Rescue to the 26 of the Crash Test, since Smart Rescue is not in the film.

## Recording

From `frontend/`, with Node 24, Playwright Chromium and FFmpeg on the path:

```bash
npm run build
npx vite preview --port 4180 --strictPort &
node scripts/record-film.ts video --frames /path/frames --out /path/ISLAND-FINAL.mp4
```

The recorder seeks the clock to frame ÷ 60 for each of the 2,376 frames across six Chromium pages, saves lossless PNGs, then encodes H.264 High, yuv420p, BT.709, CRF 16, preset slow, tune animation, fast start, no audio. Rendering took 70 seconds and encoding 16 seconds on a 22-core WSL machine. `stills` renders chosen moments at any size and `sheet` builds a labelled contact sheet.

## Verification

Ubuntu 26.04 under WSL, Node 24.24.0, Python 3.14.4, Chromium 161 headless shell, FFmpeg 8.1.

| Check | Result |
| --- | --- |
| ESLint, strict TypeScript, production build | Pass |
| Vitest | 170 passed, including 11 film tests |
| Ruff and Pytest | Pass, 50 tests |
| Playwright Chromium | 66 passed: all 64 earlier tests and two film tests |
| FFprobe | H.264 High, 1920 × 1080, yuv420p, 60/1 fps, 2,376 frames, 39.600 s, 9,518,194 bytes, one video stream and no audio |
| Full decode | `ffmpeg -f null` completed without errors. The last frame holds the logo and tagline |
| Visual review | Every scene checked at 1920 × 1080 and 1366 × 768. Frames sampled every 0.25 s from the encoded file to check transitions |

The review fixed contours drawn at the wrong origin, customers crossing labels, dark tickets in flight, overlapping labels while the copy separates, and a cramped final hold. Nobody outside the team has watched the film yet.

## Limits and next steps

- Only an internet outage is simulated. Server failure and other disruptions are left out, not shown as concepts.
- The film keeps the product fonts, Archivo Condensed, Geist and Geist Mono, which are already bundled. It uses the approved four-color palette inside the film only.
- The live route uses `requestAnimationFrame`. A slow laptop can drop frames live. The MP4 is frame-exact.
- `/film?clean` hides headlines and supporting lines but keeps numbers, labels and disclosures. A clean master was not rendered.
- Rehearse the MP4 on the venue projector. Keep the contact sheet as a fallback.
