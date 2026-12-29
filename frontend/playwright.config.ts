import { defineConfig } from '@playwright/test'

// Set ISLAND_API_ORIGIN when port 8000 is taken. The preview proxy reads the same variable.
const api = new URL(process.env.ISLAND_API_ORIGIN ?? 'http://127.0.0.1:8000')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: [
    {
      command: `python -m uvicorn app.main:app --host ${api.hostname} --port ${api.port}`,
      cwd: '../backend',
      url: new URL('/api/v1/health', api).href,
    },
    {
      command: 'npm run preview',
      url: 'http://127.0.0.1:4173',
    },
  ],
})
