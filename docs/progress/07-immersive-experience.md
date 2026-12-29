# Phase 07 · Immersive experience and presentation mode

**Branch** `claude/phase-07-immersive-experience` · 2026-12-29 · Started from `d58ba86`

Ayham assigned this phase to Claude Code. It adds a guided presentation, The Last Seat, Smart Rescue, a flight recorder and an outage readiness score. It does not change the backend, domain rules, simulation engine, offline engine, API contract or dependencies.

## What was added

| Route | Contents | Data |
| --- | --- | --- |
| `/present` | Ten scenes, driven by the keyboard | Simulated, labeled in the footer |
| `/last-seat` | IS-101 with one seat left, two desks, either owner | Preview on the domain booking rules |
| `/rescue` | Moves spare rights over a local link, or refuses without one | Experimental simulation |
| `/recovery` | Flight recorder with recovery, findings and a simulated alternative | Simulation engine |
| `/dashboard` | Outage readiness with three plans, survival estimates during an outage | Simulation engine |

`/crash-test` keeps its behavior and gains larger type, the new headline face and survival estimates.

## Structure

Paths are relative to `frontend/src/`.

- `features/presentation/` holds the scene list, the timed sequence and the scenes.
- `features/last-seat/`, `features/smart-rescue/`, `features/readiness/` and `features/black-box/` each keep data and drawing apart. The drawing components take a typed view.
- `features/playback/controller.ts` accepts an optional recovery schedule. Without one it behaves as before.
- The recorder replays recovery by sending every decision through `processBooking`, including one batch twice. The repeats are ignored by the existing operation rule.

## Presenter keys

| Key | Action |
| --- | --- |
| Space, →, Page Down | Next scene |
| ←, Page Up | Previous scene |
| P | Play or pause the scene |
| R | Restart the scene |
| Home | Back to the beginning, with every choice reset |
| O | Scenes 1 to 4: give 6C to the other desk |
| L | Scenes 5 and 6: cut or restore the local link |
| F, Esc | Fullscreen, leave |

Scenes never advance by themselves. The scene number is in the address, so a refresh keeps the place.

## Integration with Phase 06

Phase 06 (`codex/phase-06-real-integration`, `eb2c116`, PR #6) is not on main yet, so this branch builds without it. The branch `claude/phase-07-integration` merges both and passes every check below. It is for verification and is not a second delivery.

| File | On this branch | After Phase 06 |
| --- | --- | --- |
| `features/readiness/source.ts` | Engine results for plans in steps of 10 rights | `compareAllocations` |
| `features/smart-rescue/source.ts` | Domain rules | `rescueService` |
| `features/last-seat/driver.ts` | Preview driver | Stays a preview. One browser profile controls one terminal, so two real desks need two profiles on `/terminal` |
| `pages/RecoveryPage.tsx` | Simulated recorder | Opens `BlackBoxPanel` on an activated terminal |

Both branches change four files. `app/App.tsx` and `vite.config.ts` merge cleanly. `pages/CommandCenterPage.tsx` and `pages/RecoveryPage.tsx` conflict. The integration branch holds the resolution: `296c92d` merges the pages and `a45b3f9` replaces the two sources. Phase 07 removes `features/recovery/IncidentLanes.tsx`, which the recorder replaces.

## Verification

Windows 11, Node 26.15.1 and Python 3.14.11. CI is the reference for the pinned versions.

| Check | This branch | With Phase 06 |
| --- | --- | --- |
| ESLint, TypeScript, production build | Pass | Pass |
| Unit tests | 154 passed | 159 passed |
| Browser tests | 54 passed | 59 passed, including the live two-terminal flows |

The browser tests cover all ten scenes at 1920 × 1080, 1366 × 768 and 1024 × 768 with no scrolling or cut text, both seat owners, the refused rescue, a refresh, and the offline shell. Scenes 3, 6, 7 and 9 ran at 57 to 60 frames per second in headless Chromium with the processor slowed four times.

## Limits

- Both demand patterns in the readiness score are examples. The score carries no probability.
- Smart Rescue shows a concept. No device talks to another device.
- The flight recorder shows a simulated incident. Real terminal history appears in the Phase 06 panel, without the island view.
- The installed-app PNG icons keep the Phase 03 teal. The favicon uses the new one.
- Below 768px a scene can scroll. The presentation is meant for a projector or laptop.

## Next steps

1. Review and merge Phase 06, then merge main into this branch and take the two pages and two sources from `claude/phase-07-integration`.
2. Rehearse on the actual projector with the production preview.
