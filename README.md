# ISLAND

**Business Never Stops.** Offline-first business continuity and resilience testing platform for a fictional multi-branch reservation business.

The React app connects to a FastAPI and SQLite ledger. Activated terminals store bookings and synchronization receipts in IndexedDB. The production service worker caches the shell. Crash Test, readiness comparisons and Smart Rescue simulate decisions independently of the ledger.

For the hackathon, use the [final demo guide](docs/FINAL_DEMO_GUIDE.md) and [five-minute story with Arabic speaking notes](docs/PRESENTATION_STORY.md). On a prepared Windows laptop run `START-PRESENTATION.bat` for the offline story or `START-ISLAND.bat --demo last-seat` for the two-desk demonstration. The [handoff](docs/HANDOFF.md) links to the engineering specifications.

## Requirements

Install Python 3.14 with venv and pip, and Node.js 24 LTS with npm 11. Use two terminals from the repository root. The default backend address is http://127.0.0.1:8000. To change the Vite proxy target, copy .env.example to .env at the root and edit ISLAND_API_ORIGIN before starting Vite.

### Windows PowerShell

Backend terminal

```powershell
cd backend
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend terminal

```powershell
cd frontend
npm ci
npm run dev
```

### Linux or WSL

Backend terminal

```bash
cd backend
python3.14 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend terminal

```bash
cd frontend
npm ci
npm run dev
```

Open [the app](http://127.0.0.1:5173) or [the health endpoint](http://127.0.0.1:8000/api/v1/health). The endpoint returns `{"status":"ok"}`. Stop the backend to see the app report unavailable. Restart it and allow one polling interval for recovery.

## Local backend demo

The server initializes the schema at startup. Its default database is `backend/island.sqlite3`. Set `ISLAND_DB_PATH` in the backend process to use a different dedicated file. Health works without credentials. To enable administration, set a private random token in the backend shell **before starting Uvicorn**. Keep the same token in the operator environment. The backend reads environment variables directly.

Linux or WSL, from backend/

```bash
export ISLAND_ADMIN_TOKEN="$(.venv/bin/python -c 'import secrets; print(secrets.token_urlsafe(32))')"
```

Windows PowerShell, from backend/

```powershell
$env:ISLAND_ADMIN_TOKEN = .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
```

Start Uvicorn with the command above. In an operator shell with the same token, initialize both datasets once. Repeating this call preserves the current data.

```bash
curl -fsS -X POST -H "Authorization: Bearer $ISLAND_ADMIN_TOKEN" http://127.0.0.1:8000/api/v1/demo/initialize
```

```powershell
$headers = @{ Authorization = "Bearer $env:ISLAND_ADMIN_TOKEN" }
Invoke-RestMethod -Method Post -Headers $headers -Uri http://127.0.0.1:8000/api/v1/demo/initialize
```

Use the returned scope to provision each terminal once. Keep the returned credential private and separate from the admin token. The [API guide](docs/API_CONTRACT.md) shows the request bodies, idempotency rules, explicit demo reset and recovery hold. Use the [interactive API documentation](http://127.0.0.1:8000/docs) for local exploration.

## Verification

From backend/ with the virtual environment active, run the Python checks. Activate with `source .venv/bin/activate` on Linux or `.\.venv\Scripts\Activate.ps1` on Windows. You can also substitute the virtual environment's Python executable directly.

```bash
python -m ruff check .
python -m pytest
```

From frontend/ run the JavaScript checks and production build.

```bash
npm run lint
npm test
npm run build
```

For the browser test, stop the running servers and keep the backend virtual environment active in the frontend terminal. Playwright starts both servers on ports 8000 and 4173. Use the default proxy target. Install Chromium once with `npx playwright install --only-shell chromium` on Windows or `npx playwright install --with-deps --only-shell chromium` on supported Linux distributions. Run `npm run test:e2e`.

For manual offline testing, start the backend and run `npm run preview` from frontend/ after building. Open [the production preview](http://127.0.0.1:4173), wait for the service worker to activate, then switch the browser offline and reload. The shell should load and report server unavailable. The development server skips service worker registration.

## Engineering references

[Handoff](docs/HANDOFF.md) · [Architecture](docs/ARCHITECTURE.md) · [API](docs/API_CONTRACT.md) · [Domain rules](docs/DOMAIN_RULES.md) · [Offline protocol](docs/OFFLINE_PROTOCOL.md) · [Simulation](docs/SIMULATION.md) · [Design](docs/DESIGN_SYSTEM.md) · [Testing](docs/TEST_PLAN.md) · [Demo](docs/DEMO_SCRIPT.md)
