import { chromium, expect, test, type Page } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { book, disconnect, enroll, enrollment, loadService, recent, reconnect, report, setup } from './terminal-harness'

async function offlineBooking(page: Page, businessEventId: string) {
  await disconnect(page)
  const booking = await book(page, { businessEventId, requestedResourceId: 'R01' })
  await page.evaluate(() => window.island.terminalService.stop())
  await page.context().setOffline(false)
  return booking
}

test('a lost response after server commit leaves a pending operation until duplicate reconciliation', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'A', scope))
  const saved = await offlineBooking(page, scope.businessEventId)
  await page.route('**/api/v1/sync', async route => {
    const received = await route.fetch()
    expect(received.status()).toBe(200)
    await route.abort('failed')
  }, { times: 1 })
  await expect(page.evaluate(() => window.island.syncService.synchronize())).rejects.toThrow()
  expect((await report(request, 'two-terminals')).confirmed).toBe(1)
  expect(await recent(page)).toEqual([saved])
  expect(await page.evaluate(() => window.island.syncService.getStatus()))
    .toMatchObject({ attempted: 1, pending: 1, accepted: 0, duplicate: 0 })
  const progress = await page.evaluate(() => window.island.syncService.retry())
  expect(progress).toMatchObject({ attempted: 1, duplicate: 1, accepted: 0, pending: 0 })
  expect((await recent(page))[0]).toMatchObject({ status: 'synced', receipt: { status: 'duplicate' } })
  expect((await report(request, 'two-terminals'))).toMatchObject({ requests: 1, confirmed: 1, duplicate: 1 })
  expect((await page.evaluate(() => window.island.recoveryService.getTimeline())).map(e => e.type))
    .toContain('DUPLICATE_RECONCILED')
})

test('an interrupted sender resumes from the outbox on reload', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'A', scope))
  const row = await offlineBooking(page, scope.businessEventId)
  let committed!: () => void
  const sent = new Promise<void>(resolve => { committed = resolve })
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/sync', async route => {
    const response = await route.fetch()
    expect(response.ok()).toBe(true)
    committed()
    await gate
    await route.abort().catch(() => undefined)
  }, { times: 1 })
  await page.evaluate(() => { void window.island.syncService.synchronize().catch(() => undefined) })
  await sent
  expect((await recent(page))[0]).toEqual(row)
  await page.evaluate(() => window.island.terminalService.stop())
  release()
  await loadService(page, true)
  await reconnect(page)
  expect((await recent(page))[0]).toMatchObject({ operationId: row.operationId, receipt: { status: 'duplicate' } })
  expect((await report(request, 'two-terminals')).requests).toBe(1)
})

test('two tabs serialize consumption and synchronize the same outbox once', async ({ page, context, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'A', scope))
  const other = await context.newPage()
  expect((await loadService(other)).state).toBe('OFFLINE_READY')
  await disconnect(page)
  await other.evaluate(() => window.island.connectivityService.checkNow())
  const input = { businessEventId: scope.businessEventId, requestedResourceId: 'R01' }
  const repeated = await Promise.all([page, other].map(tab => book(tab, { ...input, operationId: 'same-op' })))
  expect(repeated[0]).toEqual(repeated[1])
  expect(repeated[0]?.event.outcome).toBe('confirmed')
  await expect(book(other, { ...input, operationId: 'same-op', requestedResourceId: 'R02' })).rejects.toThrow()
  const concurrent = await Promise.all(Array.from({ length: 10 }, (_, index) =>
    book(index % 2 ? page : other, { ...input, requestedResourceId: 'R02' })))
  expect(concurrent.filter(row => row.event.outcome === 'confirmed')).toHaveLength(1)
  expect(await recent(other)).toHaveLength(11)
  expect(await page.evaluate(() => window.island.survivalService.getEstimate())).toMatchObject({
    available: true, requestsPerMinute: 11 / 15,
  })
  await Promise.all([page, other].map(tab => tab.evaluate(() => window.island.terminalService.stop())))
  await context.setOffline(false)
  const results = await Promise.all([page, other].map(tab => tab.evaluate(() => window.island.syncService.retry())))
  expect(results.map(result => result.accepted).sort((a, b) => a - b)).toEqual([0, 11])
  expect(await report(request, 'two-terminals')).toMatchObject({
    confirmed: 2, waitlisted: 9, requests: 11, duplicate: 0,
  })
})

test('retained browser profile survives a full Chromium restart while offline', async ({ request }) => {
  const path = await mkdtemp(join(tmpdir(), 'island-browser-profile-'))
  const scope = await setup(request, 'two-terminals')
  const data = await enrollment(request, 'two-terminals', 'A', scope)
  const launch = () => chromium.launchPersistentContext(path, { headless: true })
  let context = await launch()
  try {
    const page = context.pages()[0]!
    await enroll(page, data)
    await disconnect(page)
    const booking = await book(page, { businessEventId: scope.businessEventId, requestedResourceId: 'R01' })
    await context.close()
    context = await launch()
    await context.setOffline(true)
    const restored = context.pages()[0]!
    expect(await loadService(restored)).toMatchObject({ state: 'OFFLINE_READY', remainingRights: 5, pendingCount: 1 })
    expect(await recent(restored)).toEqual([booking])
    const next = await book(restored, { businessEventId: scope.businessEventId, requestedResourceId: 'R01' })
    expect(next.event.outcome).toBe('waitlisted')
    await reconnect(restored)
    expect(await report(request, 'two-terminals')).toMatchObject({ requests: 2, confirmed: 1, waitlisted: 1 })
  } finally {
    await context.close()
    await rm(path, { recursive: true, force: true })
  }
})

test('partial server rejection does not restore a spent right or retry a permanent failure', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'A', scope))
  await disconnect(page)
  for (const right of ['R01', 'R02']) await book(page, { businessEventId: scope.businessEventId, requestedResourceId: right })
  await page.evaluate(() => window.island.terminalService.stop())
  await page.context().setOffline(false)
  await page.route('**/api/v1/sync', route => {
    const payload = route.request().postDataJSON()
    payload.events[0].rightId = 'R07'
    payload.events[0].requestedRightId = 'R07'
    return route.continue({ postData: payload })
  }, { times: 1 })
  const outcome = await page.evaluate(() => window.island.syncService.retry())
  expect(outcome).toMatchObject({ accepted: 1, rejected: 1, pending: 0 })
  expect((await recent(page))[1]).toMatchObject({ status: 'rejected', rejectionReason: 'right_not_owned' })
  expect(await page.evaluate(() => window.island.terminalService.getState())).toMatchObject({ remainingRights: 4 })
  expect((await page.evaluate(() => window.island.syncService.retry())).attempted).toBe(0)
  expect(await report(request, 'two-terminals')).toMatchObject({ requests: 1, confirmed: 1, rejected: 1 })
})

test('a malformed acknowledgement never clears a real pending operation', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'A', scope))
  await offlineBooking(page, scope.businessEventId)
  await page.route('**/api/v1/sync', async route => {
    const response = await route.fetch()
    const data = await response.json()
    data.receipts[0].eventId = 'wrong-id'
    await route.fulfill({ response, json: data })
  }, { times: 1 })
  await expect(page.evaluate(() => window.island.syncService.retry())).rejects.toThrow()
  expect((await recent(page))[0]?.status).toBe('pending')
  expect(await page.evaluate(() => window.island.syncService.retry())).toMatchObject({ duplicate: 1, pending: 0 })
})

test('a queue larger than the server limit is sent in order across multiple batches', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'A', scope))
  await disconnect(page)
  await page.evaluate(async businessEventId => {
    for (let sequence = 1; sequence <= 101; sequence++) {
      await window.island.bookingService.requestBooking({ businessEventId })
    }
  }, scope.businessEventId)
  await reconnect(page)
  expect(await report(request, 'two-terminals')).toMatchObject({ requests: 101, confirmed: 6, waitlisted: 95 })
  expect(await page.evaluate(() => window.island.syncService.getStatus())).toMatchObject({ pending: 0, accepted: 101 })
})
