import { expect, test, type Page } from '@playwright/test'

const headline = (page: Page) => page.getByRole('heading', { level: 1 })
const errors: string[] = []

test.beforeEach(({ page }) => {
  errors.length = 0
  page.on('pageerror', error => errors.push(error.message))
})
test.afterEach(() => { expect(errors).toEqual([]) })

test('tells the whole story from the keyboard', async ({ page }) => {
  await page.goto('/present?classic')
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('Connection lost.')
  await page.keyboard.press('ArrowRight')
  await expect(headline(page)).toHaveText('Who gets seat 6C?')
  await expect(page.getByRole('region', { name: 'Desk B' })).toContainText('Waitlisted')
  await expect(page.getByRole('region', { name: 'Desk A' })).toContainText('Confirmed')
  await page.keyboard.press('PageDown')
  await expect(headline(page)).toHaveText('One confirmation. Zero double bookings.')
  await expect(page.getByLabel('Final result')).toHaveText('1new confirmation1waitlisted request0double bookings')
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('What if an entire branch runs out?')
  await expect(page.getByText('Experimental simulation')).toBeVisible()
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('20 more customers served.', { timeout: 15_000 })
  await expect(page.getByLabel('Rescue result')).toHaveText('20more confirmed10still at Desk B0extra seats created')
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('Could we have prevented this?')
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('Test the plan before the outage.')
  await expect(page.getByRole('region', { name: 'Follow the forecast' })).toContainText('60of 100 served')
  await expect(page.getByRole('region', { name: 'Robust plan' })).toContainText('80of 100 served')
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('Every recorded request reconciled.', { timeout: 15_000 })
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('ISLAND')
  await expect(page.getByText('Business continues when the network doesn’t.')).toBeVisible()
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('ISLAND')
  await page.keyboard.press('Home')
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('waits for the presenter, pauses, restarts and survives a refresh', async ({ page }) => {
  await page.goto('/present?classic#3')
  const deskA = page.getByRole('region', { name: 'Desk A' })
  await expect(page.getByRole('region', { name: 'Desk B' })).toContainText('Waitlisted')
  await page.keyboard.press('p')
  await page.waitForTimeout(2500)
  await expect(deskA).not.toContainText('Confirmed')
  await page.keyboard.press('p')
  await expect(deskA).toContainText('Confirmed')
  await page.waitForTimeout(1500)
  await expect(page).toHaveURL(/#3$/)
  await page.keyboard.press('r')
  await expect(deskA).not.toContainText('Confirmed')
  await page.keyboard.press('ArrowLeft')
  await expect(headline(page)).toHaveText('Connection lost.')
  await page.reload()
  await expect(headline(page)).toHaveText('Connection lost.')
})

test('gives the seat to the other desk without changing who asks first', async ({ page }) => {
  await page.goto('/present?classic#4')
  await expect(headline(page)).toBeVisible()
  await page.keyboard.press('o')
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  await expect(page.getByRole('region', { name: 'Desk B' })).toContainText('Holds the right to sell 6C')
  for (let i = 0; i < 2; i++) await page.keyboard.press(' ')
  await expect(page.getByRole('region', { name: 'Desk B' })).toContainText('ConfirmedAsked first')
  await expect(page.getByRole('region', { name: 'Desk A' })).toContainText('WaitlistedAsked second')
})

test('refuses a rescue without a local link', async ({ page }) => {
  await page.goto('/present?classic#5')
  await expect(headline(page)).toBeVisible()
  await page.keyboard.press('l')
  await page.keyboard.press(' ')
  await expect(headline(page)).toHaveText('No link, no transfer.')
  await expect(page.getByTestId('rescue-waiting')).toHaveText('20')
  await expect(page.getByTestId('rescue-spare')).toHaveText('30')
  await expect(page.locator('[data-phase="sending"], [data-phase="received"]')).toHaveCount(0)
})

for (const [name, width, height] of [['projector', 1920, 1080], ['laptop', 1366, 768], ['4:3 projector', 1024, 768]] as const) {
  test(`shows every scene in full on a ${name}`, async ({ page }) => {
    // Reduced motion jumps the animations, so each scene is measured in its final layout.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    for (let scene = 1; scene <= 10; scene++) {
      await page.goto('about:blank')
      await page.goto(`/present?classic#${scene}`)
      await expect(headline(page)).toBeVisible()
      if (scene === 3) await expect(page.getByRole('region', { name: 'Desk A' })).toContainText('Confirmed', { timeout: 10_000 })
      if (scene === 4) await expect(page.getByLabel('Final result')).toBeVisible()
      const problems = await page.evaluate(() => {
        const found: string[] = []
        const { scrollWidth, scrollHeight } = document.documentElement
        if (scrollWidth > innerWidth || scrollHeight > innerHeight) found.push(`page ${scrollWidth}x${scrollHeight}`)
        const foot = document.querySelector('.deck-foot')!.getBoundingClientRect()
        for (const element of document.querySelectorAll('.deck h1, .deck h3, .deck p, .deck dt, .deck dd, .deck text')) {
          const box = element.getBoundingClientRect()
          if (box.width === 0 || element.closest('.deck-foot')) continue
          if (box.left < 0 || box.right > innerWidth || box.top < 0) found.push(`outside: ${element.textContent}`)
          if (box.bottom > foot.top + 1) found.push(`over the footer: ${element.textContent}`)
        }
        return found
      })
      expect(problems, `scene ${scene}`).toEqual([])
    }
  })
}

test('opens from the header and works from the offline shell', async ({ page, context }) => {
  await page.goto('/dashboard')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Present' }).click()
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  expect(await page.evaluate(async () => (await document.fonts.load('640 40px "Archivo Condensed"')).length)).toBeGreaterThan(0)
  await page.reload()
  await expect(headline(page)).toHaveText('One seat. Two customers.')
  await page.keyboard.press('ArrowRight')
  await expect(headline(page)).toHaveText('Internet disconnected.')
})
