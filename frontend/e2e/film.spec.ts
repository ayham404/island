import { expect, test, type Page } from '@playwright/test'

async function open(page: Page) {
  await page.goto('/film?capture')
  await page.waitForFunction(() => window.__islandFilm !== undefined)
  await page.evaluate(() => window.__islandFilm!.ready)
}

const seek = (page: Page, time: number) => page.evaluate(seconds => window.__islandFilm!.seek(seconds), time)

test('the product film seeks frame by frame, keeps its disclosures and makes no API requests', async ({ page }) => {
  const api: string[] = []
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) api.push(request.url()) })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await open(page)
  const film = page.locator('.film')
  for (const [time, text] of [
    [2, 'Three branches. One booking system.'],
    [6, 'Without ISLAND, bookings stop.'],
    [12.5, 'Bookings continue'],
    [16.8, 'duplicate'],
    [19.5, 'Concept preview'],
    [26.8, 'customers'],
    [33.5, '+26 customers served'],
    [39.5, 'Crash-test your business before reality does.'],
  ] as const) {
    await seek(page, time)
    await expect(film).toContainText(text)
  }
  await seek(page, 23)
  await expect(page.locator('.film-provenance')).toHaveText(/^Simulation/)
  await expect(page.locator('nav')).toHaveCount(0)
  expect(api).toEqual([])
})

test('the film fills a laptop screen and holds its final frame', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/film#t=38.9')
  // 1366 × 768 is slightly wider than 16:9, so the stage fits the height and fills the width within a pixel.
  const box = (await page.locator('.film').boundingBox())!
  expect(Math.abs(box.height - 768)).toBeLessThan(0.5)
  expect(Math.abs(box.width - 1366)).toBeLessThan(1)
  await expect(page.locator('.film')).toHaveAttribute('data-scene', 'brand')
  await expect(page.locator('.film-tagline')).toHaveText('Crash-test your business before reality does.')
  // The clock stops at the end, so the tagline stays.
  await expect.poll(() => page.locator('.film-tagline').evaluate(node => getComputedStyle(node).opacity), { timeout: 5000 }).toBe('1')
})
