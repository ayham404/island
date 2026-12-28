import { expect, test } from '@playwright/test'

test('shows live health and reloads the cached shell offline', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('Server connected')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('Server unavailable')
  await context.setOffline(false)
  await expect(page.getByRole('status')).toHaveText('Server connected', { timeout: 15_000 })
})
