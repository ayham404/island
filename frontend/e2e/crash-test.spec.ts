import { expect, test, type Page } from '@playwright/test'

const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const headline = (page: Page) => page.getByRole('heading', { level: 2 }).first()
const figures = (page: Page) => page.getByRole('region', { name: 'Experiment' })

async function finish(page: Page) {
  await page.getByRole('button', { name: 'Skip to results' }).click()
}

async function compare(page: Page) {
  await action(page, 'Run Crash Test').click()
  await finish(page)
  await action(page, 'Optimize Allocation').click()
  await action(page, 'Replay same demand').click()
  await finish(page)
  await page.locator('[data-main-action]').click()
}

let pageErrors: string[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto('/crash-test')
  await expect(headline(page)).toHaveText('What happens if the connection drops right now?')
})

test.afterEach(() => expect(pageErrors).toEqual([]))

test('shows the bottleneck, the proposal and the improvement', async ({ page }) => {
  await action(page, 'Run Crash Test').click()
  await finish(page)
  await expect(headline(page)).toHaveText('Amman ran out at minute 33 while 26 rights sat idle elsewhere.')
  await expect(figures(page)).toContainText('74%')
  await expect(figures(page)).toContainText('26 stranded')
  await expect(page.locator('[data-id="amman"]')).toContainText('No rights left')

  await action(page, 'Optimize Allocation').click()
  await expect(headline(page)).toHaveText('Before the next outage, move 26 rights to Amman.')
  await expect(page.locator('[data-id="amman"]')).toContainText('rights (+26)')
  await expect(page.locator('[data-id="irbid"]')).toContainText('rights (−3)')
  await expect(page.locator('[data-id="aqaba"]')).toContainText('rights (−23)')

  await action(page, 'Replay same demand').click()
  await finish(page)
  await expect(headline(page)).toHaveText('All 100 requests confirmed.')
  await page.locator('[data-main-action]').click()
  await expect(page.getByTestId('fulfillment-baseline')).toHaveText('74%')
  await expect(page.getByTestId('fulfillment-recommended')).toHaveText('100%')
  await expect(page.getByLabel('Strategy comparison')).toContainText('+26 points')
  await expect(page.getByLabel('Strategy comparison')).toContainText('+JOD 325.000')
  await expect(page.getByRole('table', { name: 'Branch comparison' })).toContainText('min 33 → min 58')
  await page.getByText('Outage Readiness Score', { exact: true }).click()
  const readiness = page.getByRole('table', { name: 'Outage Readiness Score' })
  await expect(readiness).toContainText('The Wrong Prediction')
  await expect(readiness.getByRole('row').filter({ hasText: 'robust' })).toContainText('80%')
  await expect(readiness.getByRole('row').filter({ hasText: 'forecast' })).toContainText('60%')
})

const outcomes = [
  ['The Wrong Prediction', '83%', '60%', '−23 points', 'The recommendation cost 23 bookings.'],
  ['Over Capacity', '64.67%', '66.67%', '+2 points', '3 more bookings from the same capacity.'],
  ['Two Terminals, One Outage', '71.43%', '71.43%', '0 points', 'Both allocations confirm the same number.'],
] as const
for (const [scenario, before, after, change, text] of outcomes) {
  test(`reports ${scenario} honestly`, async ({ page }) => {
    await page.getByRole('radio', { name: scenario }).check()
    await compare(page)
    await expect(headline(page)).toHaveText(text)
    await expect(page.getByTestId('fulfillment-baseline')).toHaveText(before)
    await expect(page.getByTestId('fulfillment-recommended')).toHaveText(after)
    await expect(page.getByLabel('Strategy comparison')).toContainText(change)
  })
}

test('shows a no-demand state for the quiet period', async ({ page }) => {
  await page.getByRole('radio', { name: 'Quiet Period' }).check()
  await compare(page)
  await expect(page.getByTestId('fulfillment-baseline')).toHaveText('No demand')
  await expect(page.locator('main')).not.toContainText(/NaN|Infinity|100%/)
})

test('rejects an invalid allocation and recovers on reset', async ({ page }) => {
  const rights = page.getByLabel('Amman: Initial allocation')
  await rights.fill('60')
  await expect(page.getByRole('alert')).toHaveText('Branches hold 126 rights but only 100 exist. Remove 26.')
  await expect(rights).toHaveAttribute('aria-invalid', 'true')
  await expect(action(page, 'Run Crash Test')).toBeDisabled()
  await action(page, 'Reset scenario').click()
  await expect(rights).toHaveValue('34')
  await expect(action(page, 'Run Crash Test')).toBeEnabled()
})

test('discards results when an input changes', async ({ page }) => {
  await action(page, 'Run Crash Test').click()
  await finish(page)
  await page.getByLabel('Aqaba: Actual requests during the outage').fill('40')
  await expect(headline(page)).toHaveText('What happens if the connection drops right now?')
  await action(page, 'Run Crash Test').click()
  await finish(page)
  // 34 + 30 + 33 confirmed from 130 requests.
  await expect(figures(page)).toContainText('74.62%')
  await expect(page.locator('[data-id="aqaba"]')).toContainText('Waitlisted7')
})

test('pauses, resumes and changes scenario during playback', async ({ page }) => {
  await action(page, 'Run Crash Test').click()
  const timeline = page.getByRole('slider', { name: 'Outage timeline' })
  await expect.poll(async () => Number(await timeline.inputValue())).toBeGreaterThan(50)
  await action(page, 'Pause').click()
  const held = await timeline.inputValue()
  await page.waitForTimeout(400)
  expect(await timeline.inputValue()).toBe(held)
  await action(page, 'Resume').click()
  await expect.poll(async () => Number(await timeline.inputValue())).toBeGreaterThan(Number(held))

  await page.getByRole('radio', { name: 'Two Terminals, One Outage' }).check()
  await expect(timeline).toHaveCount(0)
  await expect(page.locator('[data-id="A"]')).toContainText('of 6 rights left')
  await action(page, 'Run Crash Test').click()
  await finish(page)
  await expect(headline(page)).toHaveText('Every allocated right was used, and 4 requests still waited.')
})

test('runs the whole demo from the keyboard in presentation mode', async ({ page }) => {
  await page.keyboard.press('f')
  await expect(page.getByRole('navigation', { name: 'Primary' })).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(action(page, 'Pause')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(action(page, 'Resume')).toBeVisible()
  await page.keyboard.press('s')
  await expect(headline(page)).toContainText('Amman ran out')
  for (const text of ['move 26 rights', 'All branches connected', 'All 100 requests', '26 more bookings']) {
    await page.keyboard.press('ArrowRight')
    await expect(headline(page)).toContainText(text)
  }
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible()
})

test('accepts a shortcut as soon as the page is visible', async ({ page }) => {
  // Press F in the same task that shows the heading, before the browser can run anything else.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('[aria-label="Experiment"] h2')) return
      observer.disconnect()
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }))
    }).observe(document, { childList: true, subtree: true })
  })
  await page.reload()
  await expect(action(page, 'Exit presentation')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Primary' })).toHaveCount(0)
})

test('follows reduced motion and still reaches exact results', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await compare(page)
  await expect(page.locator('.flights')).toHaveCount(0)
  await expect(page.getByTestId('fulfillment-recommended')).toHaveText('100%')
})
