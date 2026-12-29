import { expect, test, type Page } from '@playwright/test'
import { shortScenes, storyScenes } from '../src/features/presentation/story'

const stage = (page: Page) => page.locator('.story')
const headline = (page: Page) => page.getByRole('heading', { level: 1 })
const desk = (page: Page, id: string) => page.getByRole('region', { name: 'Desk ' + id })

test('opening hides ownership, the rewind moves a single ticket, B asks first and reversal survives reload', async ({ page }) => {
  await page.goto('/present')
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  await expect(page.locator('.seat[data-state=booked]')).toHaveCount(31)
  await expect(page.locator('.seat[data-state=open]')).toHaveCount(1)
  await expect(stage(page)).not.toContainText(/permission|holds|owner/i)
  await page.keyboard.press('Space')
  await expect(headline(page)).toHaveText('Internet disconnected.')
  await expect(page.locator('.story-pass[data-unsafe]')).toHaveCount(2)
  await expect(page.getByText('Unsafe example').first()).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.story-pass')).toHaveCount(1)
  await expect(stage(page)).toContainText('Before the outage')
  await expect(stage(page)).toContainText('Desk A alone can confirm 6C.')
  await page.keyboard.press('Space')
  await expect(desk(page, 'B')).toContainText('WAITING LIST')
  await page.keyboard.press('p')
  const held = await stage(page).getAttribute('data-beat')
  await expect(stage(page)).toHaveAttribute('data-status', 'paused')
  await page.waitForTimeout(1800)
  await expect(stage(page)).toHaveAttribute('data-beat', held!)
  await expect(desk(page, 'A')).not.toContainText('BOOKING CONFIRMED')
  await page.keyboard.press('p')
  await expect(desk(page, 'A')).toContainText('BOOKING CONFIRMED')
  await expect(stage(page)).toHaveAttribute('data-status', 'finished')
  await expect(page.getByLabel('Final result')).toHaveText('1confirmed booking1waiting customer0double bookings')
  await page.keyboard.press('r')
  await expect(stage(page)).toHaveAttribute('data-beat', '0')
  await page.keyboard.press('o')
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  await expect(stage(page)).not.toContainText(/permission|holds|owner/i)
  await page.keyboard.press('h')
  await page.getByRole('button', { name: '4 · Who gets seat 6C?' }).click()
  await page.reload()
  await expect(desk(page, 'B')).toContainText('Asked firstBOOKING CONFIRMED')
  await expect(desk(page, 'A')).toContainText('Asked secondWAITING LIST')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('rescue requires a local link, reserves tickets and serves the queue progressively', async ({ page }) => {
  await page.goto('/present#6')
  await expect(page.getByTestId('rescue-spare')).toHaveText('30')
  await page.keyboard.press('l')
  await page.keyboard.press('Space')
  await expect(headline(page)).toHaveText('No local connection.')
  await expect(stage(page)).toContainText('Transfers paused to prevent double bookings.')
  await expect(page.getByTestId('rescue-waiting')).toHaveText('20')
  await expect(page.getByTestId('rescue-spare')).toHaveText('30')
  await expect(page.locator('[data-phase=sending], [data-phase=received], [data-phase=used]')).toHaveCount(0)
  await page.keyboard.press('l')
  await expect(page.locator('[data-phase=reserved]')).toHaveCount(20)
  await expect(page.locator('[data-phase=sending]')).toHaveCount(20)
  await page.keyboard.press('p')
  await expect(stage(page)).toHaveAttribute('data-status', 'paused')
  await page.keyboard.press('p')
  await expect(page.locator('[data-phase=received]')).toHaveCount(20)
  await expect(page.getByTestId('rescue-waiting')).toHaveText(/^[1-9]$/)
  await expect(headline(page)).toHaveText('20 more customers served.')
  await expect(page.getByTestId('rescue-waiting')).toHaveText('0')
  await expect(page.getByTestId('rescue-spare')).toHaveText('10')
  await expect(stage(page)).toContainText('0 extra tickets created')
  await expect(page.getByText('Experimental simulation')).toBeVisible()
})

for (const width of [1366, 1920]) {
  test(`every guided scene fits ${width} with no API requests or missing assets`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()) })
    page.on('requestfailed', request => errors.push(request.url()))
    page.on('request', request => { if (request.url().includes('/api/')) errors.push(request.url()) })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height: width === 1366 ? 768 : 1080 })
    await page.goto('/present')
    await expect(headline(page)).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    for (const [index, scene] of storyScenes.entries()) {
      if (index) await page.keyboard.press('ArrowRight')
      await expect(page.locator('.deck')).toHaveAttribute('data-scene', scene.id)
      await expect(stage(page)).toHaveAttribute('data-status', 'finished')
      const problems = await page.evaluate(() => {
        const issues: string[] = []
        const foot = document.querySelector('.deck-foot')!.getBoundingClientRect()
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) issues.push('scroll')
        for (const el of document.querySelectorAll('.story :is(h1,h3,p,dt,dd,b,span,td,th,small,svg,strong)')) {
          const box = el.getBoundingClientRect()
          if (!box.width || getComputedStyle(el).visibility === 'hidden') continue
          if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > foot.top + 1) issues.push(el.textContent ?? 'outside')
          if (el.clientWidth && el.scrollWidth > el.clientWidth + 2) issues.push('overflow ' + el.textContent)
          if (el.tagName === 'H1' && parseFloat(getComputedStyle(el).fontSize) < 48) issues.push('small headline')
        }
        return issues
      })
      expect(problems, scene.id).toEqual([])
      if (scene.id === 'test') {
        await expect(stage(page)).toContainText('26 people are waiting.')
        await expect(stage(page)).toContainText('26 tickets are sitting unused.')
        await expect(stage(page)).toContainText('3 unused tickets')
        await expect(stage(page)).toContainText('23 unused tickets')
      }
      if (scene.id === 'better') {
        await expect(stage(page)).toContainText('+26 customers served')
        await expect(stage(page)).toContainText('Before 74 served')
        await expect(stage(page)).toContainText('After 100 served')
      }
      if (scene.id === 'forecast') {
        await expect(page.locator('tbody tr')).toHaveText(['Equal split748374', 'Forecast split1006060', 'Balanced plan808080'])
      }
      if (scene.id === 'return') {
        await expect(headline(page)).toHaveText('Every recorded request reconciled.')
        await expect(page.locator('.story-receipts dd')).toHaveText(['100', '74', '26', '0'])
        await expect(stage(page)).toContainText('1 repeated request recognized.')
      }
    }
    expect(errors).toEqual([])
  })
}

test('short route keeps its place offline and the presenter controls when it ends', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/present?short')
  await expect(headline(page)).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload()
  await expect(headline(page)).toBeVisible()
  await context.setOffline(true)
  for (const [index, scene] of shortScenes.entries()) {
    if (index) await page.keyboard.press('Space')
    await expect(page.locator('.deck')).toHaveAttribute('data-scene', scene.id)
  }
  await page.reload()
  await expect(headline(page)).toHaveText('The connection dropped.The booking didn’t.')
  await page.keyboard.press('Space')
  await expect(page.locator('.deck')).toHaveAttribute('data-scene', 'closing')
  await page.keyboard.press('Home')
  await expect(page).toHaveURL(/\/present\?short#1$/)
})
