# ISLAND

**Business Never Stops.** Offline-first business continuity and resilience testing platform for a fictional multi-branch reservation business.

The app runs a FastAPI health endpoint and a minimal React connectivity screen. A production service worker caches the shell. Phase 02 adds a standalone TypeScript booking and Crash Test engine. Run its tests with `npm test` in frontend/. See the [product specification](docs/PRODUCT.md), [Phase 02 report](docs/progress/02-core-engine.md) and [integration examples](docs/HANDOFF.md).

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
