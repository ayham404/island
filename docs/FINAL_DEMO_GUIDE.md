# ISLAND · Final demo guide

**The fastest launch on the prepared laptop is `START-PRESENTATION.bat`.** It opens the full English story locally. The browser needs no internet or backend. The team can narrate in Arabic using the [scene cues](PRESENTATION_STORY.md). Use the actual terminal for the live proof.

## Prepare while online

Use Windows with the Python launcher, Python 3.14, Node.js 24 LTS with npm 11 and an up-to-date Chromium browser such as Edge. The release was also exercised with Python 3.13 on Windows. Check `py -3 --version`, `node -v` and `npm -v` in Command Prompt. Use a writable local folder. No administrator rights are needed.

Open Command Prompt in the project folder. Close any old ISLAND tabs and stop a previous launcher first. Run this once after a fresh checkout or source change.

```bat
PREPARE-DEMO.bat
START-PRESENTATION.bat
```

Preparation installs the pinned backend packages into `backend\.venv-win`, runs `npm ci` and builds the production app. Use `PREPARE-DEMO.bat --slides-only` to skip backend preparation. The scripts check the build fingerprint and the service worker's asset list. A prepared build needs only Python and the browser at launch. Do the first run before the event. Wait for the opening, reload once online and test a second reload with DevTools set to Offline.

The launchers bind only to loopback and open the default browser. Use `--no-open` to print the URL for a specific browser. Use `STOP-ISLAND.bat` before switching launchers. It signals the local supervisor, which shuts down its own server and backend child. It leaves other applications alone. No package installation runs on startup.

## Which route to use

| Route | Purpose |
| --- | --- |
| `/present` | Full 13-scene simulation. Use `START-PRESENTATION.bat` or open it from the full app. |
| `/present?short` | Ten-scene cut. Start with `START-PRESENTATION.bat --short`. |
| `/present?classic` | Earlier ten-scene visual tour. |
| `/film` | Silent 39.6-second product film for the pitch. Autoplays, holds the final frame, Space pauses, R restarts. The recorded MP4 is the primary asset. See the [film report](progress/09-product-film.md). |
| `/dashboard` | Command Center. Select **Live** and sign in for actual server observations. |
| `/terminal` | Actual bookings after one-time activation. The initial preview is disposable. |
| `/last-seat` | Interactive two-desk preview using the shared booking rule. |
| `/rescue` | Experimental simulation of a handoff with a local connection. |
| `/crash-test` | Configurable outage simulation and strategy comparison. |
| `/recovery` | Local recorded Black Box on an activated profile. Also offers the simulated recorder. |

Use `http://127.0.0.1:4173` for every window. Keep the host and port identical across refreshes. The browser stores data separately for each origin and profile. Use the **full app** when showing actual operations. The presentation-only host serves the production assets without starting a backend.

## Keys

| Key | Action |
| --- | --- |
| Space, Right, Page Down | Next scene |
| Left, Page Up | Previous scene |
| P | Pause or resume the current sequence. Replay after completion. |
| R | Restart this scene |
| O | Start a fresh seat story with the other desk as owner, from scenes 1–4 |
| L | Cut or restore the local connection in the two booth scenes |
| F | Toggle fullscreen |
| H | Open shortcuts and the scene navigator. Select a scene to jump. |
| Home | Return to opening with A as owner and local connection available |
| Escape | Close the open help panel first. Otherwise leave for Command Center. |

Scenes hold their last frame until you advance. A refresh keeps the scene, owner and local link choice. `#4` opens scene 4 within the selected cut. Reduced motion jumps to the result. For the animated walkthrough use normal motion. Use English keyboard input for letter shortcuts. Keep browser zoom at 100% and press F on the presentation window.

## Real Last Seat demonstration

Use **two independent, retained browser profiles** for desks A and B. A third operator profile keeps sign-in and the projection separate. Two tabs in a profile share a terminal. Use fresh test profiles for each generation. Keep the operator code and enrollment files off the projected screen.

1. Run `STOP-ISLAND.bat`, then `START-ISLAND.bat --demo last-seat`. The first run initializes the synthetic datasets and issues private A.json and B.json files in a temporary folder. The terminal prints the folder, operator code and actual port. The default database is `backend\island.sqlite3`. To isolate a rehearsal, choose a fresh file with `set "ISLAND_DB_PATH=%TEMP%\island-rehearsal.sqlite3"` before launch. Keep the same path for recovery.
2. In each profile open `http://127.0.0.1:4173/terminal`, wait for the page, then reload online. Select **Activate terminal** and import the matching file once. Verify identity, generation, **Ready for offline refresh** and **CONNECTED**. Remove the private files after successful activation. Keep the activated profiles.
3. On a third window open Command Center → Live, enter the operator code and choose **IS-101 · Last Seat**. Check 31 confirmed and one unused assigned seat. On the terminals select 6C. A sees **Available here**, B sees **Remote status unknown**. Only A can confirm.
4. Open DevTools in each terminal window. Choose Network → Offline in **both**. Wait for **Island Mode**. The browser blocks real requests to the local backend. Turning off public internet can leave localhost reachable.
5. On B first click **Add to waitlist**. On A click **Confirm booking**. Show **Saved locally**. Refresh both with the connection still cut. Each still has one pending operation. The central ledger still knows only the original 31 bookings.
6. Restore networking. Leave the tabs active and wait for accepted receipts and zero pending. Click **Retry sync** again. Confirm **32 confirmed · 1 waitlisted** in the operator window. The single new confirmation belongs to 6C. In each terminal's Recovery Center inspect the recorded sequence and server receipt times.
7. To repeat with B as owner, first drain both queues and close the old profiles. Run `STOP-ISLAND.bat` followed by `START-ISLAND.bat --demo last-seat --reset --owner B`. Use the same database, fresh profiles and the new files. B confirms first, A waits. Use `--owner A` for the next rehearsal. Reset retires a generation and invalidates older operations. Never reset while a desk has unsent work.

On an already activated generation, use `START-ISLAND.bat` without `--demo` to resume. Enrollment is one-time. For other datasets pass `--demo two-terminals` or `--demo branches`. Use the [engineering guide](PHASE_06_INTEGRATION.md) for direct API setup.

## Ports, credentials and recovery

The default frontend is 4173 and the backend is 8000. If 8000 is occupied the launcher tries 8010. It reports port conflicts and leaves the other process running. Configure ports in Command Prompt before starting.

```bat
set "ISLAND_BACKEND_PORT=8010"
set "ISLAND_FRONTEND_PORT=4173"
START-ISLAND.bat
```

The launcher reads `ISLAND_ADMIN_TOKEN` and `ISLAND_OPERATOR_CODE` from the environment or generates separate random values for the session. It displays only the operator code. The administrative token stays in the backend process environment. Operator access expires on restart. Keep the new code private. Never put credentials in frontend files, URLs or version control.

| Situation | Recovery |
| --- | --- |
| Missing build, changed source or failing asset check | Prepare while online. If the network is unavailable, play the local MP4. |
| Old presentation after switching builds | Close every tab for the origin, reopen and reload. Use a fresh presentation profile if necessary. Preserve enrolled profiles and their IndexedDB. |
| Backend or frontend port busy | Stop the previous launcher or choose a free port. Keep the same frontend origin for enrolled terminals. |
| A terminal opens in preview | Check the browser profile and exact origin. Use its original enrollment only if the profile is new. |
| Missing storage, blocked enrollment or retired generation | Preserve the profile. Use the explicit recovery procedure or a new synthetic generation once queues are settled. |
| Connection appears healthy during a test | Use DevTools Offline for both windows. Check the actual network request and Island Mode. |
| Pending after recovery | Restore the same backend database and origin. Keep the tab open, then use Retry sync. Sign in again after server restart. |
| Outage on stage | Use the full local video, then the short one if time is tight. The contact sheet is the final fallback. |

## Scope and fallback

The guided story computes outcomes locally. The unsafe duplicate tickets illustrate a risk. Smart Rescue assumes a local path and simulates a transfer, even with the internet disconnected. It sends no peer messages. Forecast comparisons and the recovery replay describe tested scenarios. The proposed subscription is a business proposal.

Activated terminals persist operations in IndexedDB. The backend checks ownership and deduplicates submissions. A disconnected desk cannot see other desks' latest records. Pending counts become unknown after the server's freshness window. Local state requires trusted devices and retained browser storage. There is no closed-browser delivery guarantee. Physical devices require a reachable secure HTTPS origin, a shared backend and an appropriate proxy. This launcher targets one computer.

Local review materials are under `review/phase-08/` on the prepared laptop. Keep a copy of `full.mp4`, `short.mp4`, `contact-sheet.jpg` and the keyboard reference outside the browser. The two silent videos are for live narration. Source control excludes these files.
