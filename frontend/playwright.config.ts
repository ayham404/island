import { defineConfig } from '@playwright/test'
import { randomBytes, randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// A fresh database and operator token are shared by this test run's workers only.
process.env.ISLAND_TEST_ADMIN ??= randomBytes(32).toString('hex')
process.env.ISLAND_TEST_DB ??= join(tmpdir(), `island-${randomUUID()}.sqlite3`)

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: [
    {
      command: 'python -m uvicorn app.main:app --host 127.0.0.1 --port 8000',
      cwd: '../backend',
      env: { ISLAND_ADMIN_TOKEN: process.env.ISLAND_TEST_ADMIN, ISLAND_DB_PATH: process.env.ISLAND_TEST_DB },
      url: 'http://127.0.0.1:8000/api/v1/health',
    },
    {
      command: 'npm run preview',
      url: 'http://127.0.0.1:4173',
    },
  ],
})
