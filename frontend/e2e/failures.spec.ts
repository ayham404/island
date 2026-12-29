import { expect, test } from '@playwright/test'
import { admin, book, disconnect, enroll, enrollment, loadService, recent, report, setup } from './terminal-harness'

test('activation refuses an invalid grant and an interrupted claim requires recovery', async ({ request, page }) => {
  const scope = await setup(request, 'two-terminals')
  const data = await enrollment(request, 'two-terminals', 'A', scope)
  await loadService(page)
  const invalid = { ...data, grants: [...data.grants, ...data.grants] }
  await expect(page.evaluate(profile => window.island.terminalService.provision(profile), invalid)).rejects.toThrow()
  expect((await page.evaluate(() => window.island.terminalService.getState())).state).toBe('UNPROVISIONED')
  await page.route('**/api/v1/terminals/A/activate', async route => {
    expect((await route.fetch()).ok()).toBe(true)
    await route.abort()
  }, { times: 1 })
  await expect(page.evaluate(profile => window.island.terminalService.provision(profile), data)).rejects.toThrow()
  expect((await loadService(page, true)).state).toBe('RECOVERY_REQUIRED')
  await expect(book(page, scope)).rejects.toThrow()
  await expect(page.evaluate(profile => window.island.terminalService.provision(profile), data)).rejects.toThrow()
  expect((await report(request, 'two-terminals')).confirmed).toBe(0)
})

test('a second browser cannot import the same activation even before the first sync', async ({ browser, page, request }) => {
  const scope = await setup(request, 'two-terminals')
  const data = await enrollment(request, 'two-terminals', 'B', scope)
  await enroll(page, data)
  await disconnect(page)
  await book(page, scope)
  const context = await browser.newContext()
  try {
    const clone = await context.newPage()
    await loadService(clone)
    await expect(clone.evaluate(profile => window.island.terminalService.provision(profile), data)).rejects.toThrow()
    expect((await clone.evaluate(() => window.island.terminalService.getState())).state).toBe('RECOVERY_REQUIRED')
  } finally {
    await context.close()
  }
})

for (const store of ['profiles', 'operations', 'rights'] as const) {
  test(`loss of ${store} blocks booking and never restores the original balance`, async ({ page, request }) => {
    const scope = await setup(request, 'two-terminals')
    const data = await enrollment(request, 'two-terminals', 'A', scope)
    await enroll(page, data)
    await disconnect(page)
    await book(page, scope)
    await page.evaluate(async name => {
      window.island.terminalService.stop()
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open('island-terminal')
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      const tx = db.transaction(name, 'readwrite')
      tx.objectStore(name).clear()
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    }, store)
    expect((await loadService(page, true)).state).toBe('RECOVERY_REQUIRED')
    await expect(book(page, scope)).rejects.toThrow()
    await expect(page.evaluate(profile => window.island.terminalService.provision(profile), data)).rejects.toThrow()
  })
}

test('failed local write aborts the booking and right consumption together', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'A', scope))
  await disconnect(page)
  const outcome = await page.evaluate(async input => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'operations') throw new DOMException('Write failed', 'QuotaExceededError')
      return add.apply(this, args)
    }
    try {
      await window.island.bookingService.requestBooking(input)
      return 'incorrect success'
    } catch {
      return 'aborted'
    } finally {
      IDBObjectStore.prototype.add = add
    }
  }, scope)
  expect(outcome).toBe('aborted')
  expect(await page.evaluate(() => window.island.terminalService.getState()))
    .toMatchObject({ pendingCount: 0, remainingRights: 6 })
  expect((await book(page, scope)).event).toMatchObject({ sequence: 1, rightId: 'R01' })
})

test('stale generation blocks the terminal and preserves the original queue', async ({ page, request }) => {
  const scope = await setup(request, 'last-seat')
  await enroll(page, await enrollment(request, 'last-seat', 'A', scope))
  await disconnect(page)
  const row = await book(page, { ...scope, requestedResourceId: 'R23' })
  const reset = await request.post('/api/v1/demo/last-seat/reset', {
    headers: admin, data: { confirm: 'RESET_DEMO', expectedGeneration: scope.allocationGeneration, authorizedTerminal: 'B' },
  })
  expect(reset.ok()).toBe(true)
  await page.context().setOffline(false)
  await expect.poll(() => page.evaluate(async () => (await window.island.terminalService.getState()).state))
    .toBe('INVALID_GENERATION')
  expect(await recent(page)).toEqual([row])
  expect((await loadService(page, true)).state).toBe('INVALID_GENERATION')
  await expect(book(page, scope)).rejects.toThrow()
  expect(await report(request, 'last-seat')).toMatchObject({ confirmed: 31, waitlisted: 0 })
})

test('authentication failure holds the profile and keeps operations pending', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'B', scope))
  await disconnect(page)
  const row = await book(page, scope)
  await page.route('**/api/v1/terminals/B/heartbeat', route => route.continue({
    headers: { ...route.request().headers(), authorization: 'Bearer invalid' },
  }))
  await page.context().setOffline(false)
  await expect.poll(() => page.evaluate(async () => (await window.island.terminalService.getState()).state))
    .toBe('RECOVERY_REQUIRED')
  expect(await recent(page)).toEqual([row])
  expect((await report(request, 'two-terminals')).requests).toBe(0)
  await expect(book(page, scope)).rejects.toThrow()
})

test('offline booking estimates distinguish inactivity, insufficient history and exhaustion', async ({ page, request }) => {
  const scope = await setup(request, 'two-terminals')
  await enroll(page, await enrollment(request, 'two-terminals', 'B', scope))
  await disconnect(page)
  expect(await page.evaluate(() => window.island.survivalService.getEstimate())).toMatchObject({
    available: false, reason: 'no-demand', minutes: null,
  })
  await book(page, scope)
  expect(await page.evaluate(() => window.island.survivalService.getEstimate())).toMatchObject({
    available: false, reason: 'insufficient-history', minutes: null,
  })
  await expect(book(page, { ...scope, requestedResourceId: 'unknown-seat' })).rejects.toThrow()
  await expect(book(page, { businessEventId: 'old-event' })).rejects.toThrow()
  expect(await recent(page)).toHaveLength(1)
  const prior = await book(page, { ...scope, requestedResourceId: 'R01' })
  expect(prior.event.outcome).toBe('waitlisted')
  expect((await page.evaluate(() => window.island.terminalService.getState())).remainingRights).toBe(3)
  for (let i = 0; i < 3; i++) await book(page, scope)
  expect(await page.evaluate(() => window.island.survivalService.getEstimate())).toMatchObject({
    available: true, minutes: 0,
  })
})
