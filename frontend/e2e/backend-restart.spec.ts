import { expect, test } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { book, enroll, enrollment, recent, reconnect, report, setup } from './terminal-harness'

test('backend failure with internet still online and automatic recovery after a real restart', async ({ page, playwright }) => {
  const folder = await mkdtemp(join(tmpdir(), 'island-restart-'))
  let server: ChildProcess | undefined
  let origin = ''
  async function launch() {
    const child = spawn('python', ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '0', '--no-use-colors'], {
      cwd: '../backend',
      env: { ...process.env, ISLAND_ADMIN_TOKEN: process.env.ISLAND_TEST_ADMIN, ISLAND_DB_PATH: join(folder, 'db.sqlite3') },
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    server = child
    await new Promise<void>((resolve, reject) => {
      child.on('error', reject)
      child.on('exit', code => reject(new Error('Server exited before startup: ' + code)))
      let output = ''
      child.stderr.on('data', chunk => {
        output += chunk.toString()
        const match = output.match(/Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/)
        if (match) {
          origin = match[1]!
          resolve()
        }
      })
    })
  }
  async function shutdown() {
    if (!server || server.exitCode !== null || server.signalCode !== null) return
    const exited = once(server, 'exit')
    server.kill('SIGTERM')
    await exited
  }
  let operator: Awaited<ReturnType<typeof playwright.request.newContext>> | undefined
  try {
    await launch()
    operator = await playwright.request.newContext({ baseURL: origin })
    const scope = await setup(operator, 'two-terminals')
    const data = await enrollment(operator, 'two-terminals', 'A', scope)
    // Keep the shell origin stable while routing API calls to the independently restarted server.
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname
      const response = await route.fetch({ url: origin + path, timeout: 2500, maxRetries: 0 }).catch(() => undefined)
      if (response) await route.fulfill({ response })
      else await route.abort('connectionrefused')
    })
    await enroll(page, data)
    await book(page, scope)
    await reconnect(page)
    expect((await report(operator, 'two-terminals')).confirmed).toBe(1)
    await shutdown()
    expect(await page.evaluate(() => navigator.onLine)).toBe(true)
    await page.evaluate(() => window.island.connectivityService.checkNow())
    await expect.poll(() => page.evaluate(() => window.island.connectivityService.getState())).toBe('OFFLINE')
    const local = await book(page, scope)
    expect(local).toMatchObject({ offline: true, status: 'pending', event: { rightId: 'R02' } })
    await launch()
    await expect.poll(async () => (await recent(page))[0]?.status, { timeout: 15_000 }).toBe('synced')
    await operator.dispose()
    operator = await playwright.request.newContext({ baseURL: origin })
    expect(await report(operator, 'two-terminals')).toMatchObject({ confirmed: 2, requests: 2 })
  } finally {
    await operator?.dispose()
    await shutdown()
    await rm(folder, { recursive: true, force: true })
  }
})
