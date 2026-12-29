import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import type { CommandCenter, EventScope } from '../src/types/domain'
import type { BookingInput, Enrollment, InventoryItem, Readiness } from '../src/types/offline'

declare global {
  interface Window {
    island: typeof import('../src/services/terminal')
  }
}

export const base = 'http://127.0.0.1:4173'
export const admin = { Authorization: 'Bearer ' + process.env.ISLAND_TEST_ADMIN }
type Demo = 'two-terminals' | 'last-seat'

export async function setup(request: APIRequestContext, demo: Demo, owner: 'A' | 'B' = 'A'): Promise<EventScope> {
  const initialize = demo === 'last-seat' ? '/demo/last-seat/initialize' : '/demo/initialize'
  const response = await request.post('/api/v1' + initialize, { headers: admin })
  expect(response.ok()).toBe(true)
  const initialized = await response.json()
  const scope = demo === 'last-seat' ? initialized : initialized.datasets.find((d: { datasetId: string }) => d.datasetId === demo)
  const reset = await request.post('/api/v1/demo/' + demo + '/reset', {
    headers: admin,
    data: {
      expectedGeneration: scope.allocationGeneration, confirm: 'RESET_DEMO',
      ...(demo === 'last-seat' ? { authorizedTerminal: owner } : {}),
    },
  })
  expect(reset.ok()).toBe(true)
  const { businessEventId, allocationGeneration } = await reset.json()
  return { businessEventId, allocationGeneration }
}

export async function enrollment(request: APIRequestContext, demo: Demo, terminal: string, scope: EventScope): Promise<Enrollment> {
  const response = await request.post(`/api/v1/datasets/${demo}/terminals/${terminal}/provision`, {
    headers: admin, data: scope,
  })
  expect(response.status()).toBe(201)
  return response.json()
}

export async function report(request: APIRequestContext, demo: Demo) {
  const response = await request.get(`/api/v1/datasets/${demo}/recovery`, { headers: admin })
  expect(response.ok()).toBe(true)
  return response.json() as Promise<Pick<CommandCenter, 'confirmed' | 'waitlisted' | 'requests' | 'processedValueMinor'> & {
    timeline: CommandCenter['activity']
    inventory?: InventoryItem[]
    duplicate: number
    rejected: number
  }>
}

export async function loadService(page: Page, reload = false): Promise<Readiness> {
  if (reload) await page.reload()
  else await page.goto(base)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) await page.reload()
  return page.evaluate(async () => {
    const url = '/assets/terminal.js'
    window.island = await import(url)
    return window.island.terminalService.start()
  })
}

export async function enroll(page: Page, data: Enrollment) {
  expect((await loadService(page)).state).toBe('UNPROVISIONED')
  const state = await page.evaluate(profile => window.island.terminalService.provision(profile), data)
  expect(state.state).toBe('OFFLINE_READY')
  await expect.poll(() => page.evaluate(() => window.island.connectivityService.getState())).toBe('CONNECTED')
  return state
}

export async function provisionPair(browser: Browser, request: APIRequestContext, demo: Demo, owner: 'A' | 'B' = 'A') {
  const scope = await setup(request, demo, owner)
  const terminals = await Promise.all(['A', 'B'].map(async name => {
    const context = await browser.newContext()
    const page = await context.newPage()
    const data = await enrollment(request, demo, name, scope)
    await enroll(page, data)
    return { page, data }
  }))
  return { scope, pages: terminals.map(item => item.page), terminals }
}

// Deliberately resend acknowledged wire events for the server idempotency check.
export async function replay(request: APIRequestContext, terminals: { page: Page; data: Enrollment }[]) {
  for (const { page, data } of terminals) {
    const rows = await recent(page)
    const events = rows.map(row => row.event).sort((a, b) => a.sequence - b.sequence)
    const reply = await request.post('/api/v1/sync', {
      headers: { Authorization: 'Bearer ' + data.credential },
      data: { identity: data.identity, events },
    })
    expect(reply.ok()).toBe(true)
    const body = await reply.json()
    expect(body.receipts.map((receipt: { status: string }) => receipt.status)).toEqual(events.map(() => 'duplicate'))
  }
}

export function book(page: Page, input: BookingInput) {
  return page.evaluate(value => window.island.bookingService.requestBooking(value), input)
}

export async function disconnect(page: Page) {
  await page.context().setOffline(true)
  await page.evaluate(() => window.island.connectivityService.checkNow())
  await expect.poll(() => page.evaluate(() => window.island.connectivityService.getState())).toBe('OFFLINE')
}

export async function reconnect(page: Page) {
  await page.context().setOffline(false)
  await expect.poll(() => page.evaluate(async () => {
    const state = await window.island.syncService.getStatus()
    return { pending: state.pending, connection: window.island.connectivityService.getState() }
  }), { timeout: 15_000 }).toEqual({ pending: 0, connection: 'CONNECTED' })
}

export function recent(page: Page) {
  return page.evaluate(() => window.island.bookingService.getRecentBookings())
}
