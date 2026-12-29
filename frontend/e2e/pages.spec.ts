import { expect, test } from '@playwright/test'

test('opens the Command Center and moves between pages', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('If the connection dropped now, Amman would sell out in 33 minutes.')
  for (const [name, path] of [['Crash Test', '/crash-test'], ['Business Terminal', '/terminal'], ['Recovery Center', '/recovery']] as const) {
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name }).click()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  }
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Business Terminal' })).toBeVisible()
  await page.goto('/missing')
  await expect(page.getByText('There is nothing at this address.')).toBeVisible()
})

test('keeps local activity out of the central server view', async ({ page }) => {
  await page.goto('/dashboard')
  await page.getByRole('slider', { name: 'Outage timeline' }).fill('800')
  const amman = page.getByRole('table', { name: 'Branch status' }).getByRole('row', { name: /Amman/ })
  await expect(amman).toContainText('No rights left')
  await page.getByRole('button', { name: 'Central server view' }).click()
  await expect(amman).toContainText('No contact')
  await expect(amman).toContainText('34 last known')
  await expect(page.locator('[data-id="amman"]')).toContainText('No contact')
  await expect(page.locator('main')).not.toContainText('No rights left')
})

test('shows no invented data in the live view', async ({ page }) => {
  await page.goto('/dashboard')
  await page.getByRole('button', { name: 'Live', exact: true }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Live branch data is not connected yet.')
  await expect(page.getByRole('table', { name: 'Branch status' }).getByText('No data')).toHaveCount(3)
  await expect(page.getByRole('table', { name: 'Branch status' })).not.toContainText(/\d/)
})

test('previews bookings without storing or sending them', async ({ page }) => {
  const sent: string[] = []
  page.on('request', request => { if (request.method() !== 'GET') sent.push(request.url()) })
  await page.goto('/terminal')
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByTestId('rights-left')).toHaveText('33')
  await page.getByRole('button', { name: 'Simulate lost connection' }).click()
  await expect(page.getByText('Island Mode')).toBeVisible()
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Simulate 10 requests' }).click()
  await expect(page.getByTestId('rights-left')).toHaveText('0')
  await expect(page.getByText('No rights left. Request added to the waitlist.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Terminal activity' })).toContainText('40')
  expect(sent).toEqual([])
  expect(await page.evaluate(async () => (await indexedDB.databases()).map(database => database.name).filter(name => !name?.startsWith('workbox')))).toEqual([])
  await page.reload()
  await expect(page.getByTestId('rights-left')).toHaveText('34')
})

test('replays a simulated incident without claiming synchronization', async ({ page }) => {
  await page.goto('/recovery')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Replay a simulated outage.')
  await expect(page.getByRole('region', { name: 'Synchronization' })).toContainText('Not available in a simulation')
  await expect(page.getByLabel('Events, newest first')).toContainText('Amman has no rights left')
  await page.getByRole('slider', { name: 'Outage timeline' }).fill('300')
  await expect(page.getByLabel('Events, newest first')).not.toContainText('Amman has no rights left')
})

for (const [name, width, height] of [['projector', 1920, 1080], ['laptop', 1366, 768], ['tablet', 820, 1180], ['phone', 390, 844]] as const) {
  test(`fits a ${name} without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    for (const path of ['/dashboard', '/last-seat', '/crash-test', '/terminal', '/rescue', '/recovery']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
      expect(await page.locator('main').evaluate(main => main.scrollWidth - main.clientWidth), path).toBeLessThanOrEqual(0)
      // Branch figures sit inside the stage, so none may pass its lower edge.
      const clipped = await page.locator('.branch-tally').evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().bottom - item.closest('.stage')!.getBoundingClientRect().bottom)))
      expect(clipped.filter(distance => distance > 0), `${path} clipped figures`).toEqual([])
    }
  })
}

test('loads every page and its font from the offline shell', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await context.setOffline(true)
  for (const path of ['/crash-test', '/last-seat', '/rescue', '/terminal', '/recovery', '/dashboard']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
    await expect(page.getByRole('status')).toHaveText('Server unavailable')
  }
  expect(await page.evaluate(async () => (await document.fonts.load('16px Geist')).length)).toBeGreaterThan(0)
})
