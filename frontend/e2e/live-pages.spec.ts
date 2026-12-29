import { expect, test, type Page } from '@playwright/test'
import { enrollment, report, setup } from './terminal-harness'

declare global {
  interface Window {
    setDemoOffline(offline: boolean): Promise<void>
  }
}

test('the public controller verifies network isolation, retries safely and reverses a new generation', async ({ page, request, browser }) => {
  await setup(request, 'last-seat', 'A')
  await signIn(page)
  const scope = await page.evaluate(async () => {
    const path = '/assets/islandExperience.js'
    const { lastSeatController } = await import(path) as typeof import('../src/services/islandExperience')
    return lastSeatController.initialize()
  })
  expect(scope.authorizedTerminal).toBe('A')
  const context = await browser.newContext()
  try {
    const tab = await context.newPage()
    const { businessEventId, allocationGeneration } = scope
    await activate(tab, await enrollment(request, 'last-seat', 'A', { businessEventId, allocationGeneration }))
    await tab.exposeFunction('setDemoOffline', (offline: boolean) => context.setOffline(offline))
    const result = await tab.evaluate(async () => {
      const path = '/assets/islandExperience.js'
      const { createLastSeatController, blackBoxService } = await import(path) as typeof import('../src/services/islandExperience')
      const controller = createLastSeatController({ setOffline: window.setDemoOffline })
      const offline = await controller.disconnect()
      const first = await controller.request('Demo passenger', 'test-seat-one')
      const repeat = await controller.request('Demo passenger', 'test-seat-one')
      const connected = await controller.reconnect()
      await controller.synchronize()
      const retry = await controller.retry()
      const box = await blackBoxService.load()
      return { offline, first, repeat, connected, retry, summary: box.summary }
    })
    expect(result.offline).toBe('OFFLINE')
    expect(result.first).toMatchObject({ resourceLabel: '6C', status: 'pending', offline: true, passengerDisplayName: 'Demo passenger' })
    expect(result.first).toEqual(result.repeat)
    expect(result.connected).toBe('CONNECTED')
    expect(result.retry.pending).toBe(0)
    expect(result.summary).toMatchObject({ confirmed: 1, unused: 0, estimatedValueMinor: 12500 })
    expect((await report(request, 'last-seat')).confirmed).toBe(32)
  } finally {
    await context.close()
  }
  const next = await page.evaluate(async original => {
    const path = '/assets/islandExperience.js'
    const { lastSeatController } = await import(path) as typeof import('../src/services/islandExperience')
    return lastSeatController.reverseOwnership(original)
  }, scope)
  expect(next).toMatchObject({ allocationGeneration: scope.allocationGeneration + 1, authorizedTerminal: 'B' })
  expect((await report(request, 'last-seat')).confirmed).toBe(31)
})

async function activate(page: Page, data: unknown) {
  await page.goto('/terminal')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload()
  await page.getByLabel('Activate terminal').setInputFiles({
    name: 'terminal.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(page.getByText('Ready for offline refresh.', { exact: false })).toBeVisible()
  await expect(page.getByText('CONNECTED', { exact: true })).toBeVisible()
}

async function signIn(page: Page) {
  await page.goto('/dashboard')
  await page.getByRole('button', { name: 'Live', exact: true }).click()
  await page.getByLabel('Operator code').fill(process.env.ISLAND_TEST_OPERATOR!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Dataset')).toBeVisible()
}

for (const owner of ['A', 'B'] as const) {
  test(`Live IS-101 pages, B requests 6C first and ${owner} owns it`, async ({ browser, request, page }) => {
    const scope = await setup(request, 'last-seat', owner)
    const a = await browser.newContext()
    const b = await browser.newContext()
    try {
      const first = await a.newPage()
      const second = await b.newPage()
      await Promise.all([first, second].map(async (tab, index) => {
        await activate(tab, await enrollment(request, 'last-seat', index ? 'B' : 'A', scope))
        await tab.context().setOffline(true)
        await expect(tab.getByText('Island Mode', { exact: true })).toBeVisible()
        await tab.getByRole('combobox', { name: 'Seat' }).selectOption('R23')
      }))
      for (const [tab, id] of [[second, 'B'], [first, 'A']] as const) {
        const confirmed = id === owner
        await tab.getByRole('button', { name: confirmed ? 'Confirm booking' : 'Add to waitlist' }).click()
        await expect(tab.getByText(confirmed ? 'Confirmed 6C · Saved locally' : 'Waitlisted 6C · Saved locally')).toBeVisible()
        await tab.reload()
        await expect(tab.getByRole('table', { name: 'Recent activity' })).toContainText('pending')
      }
      expect((await report(request, 'last-seat')).confirmed).toBe(31)
      await Promise.all([a.setOffline(false), b.setOffline(false)])
      for (const tab of [first, second]) {
        await expect(tab.getByRole('table', { name: 'Recent activity' })).toContainText('accepted')
      }
      await signIn(page)
      await page.getByLabel('Dataset').selectOption('last-seat')
      await expect(page.getByRole('heading', { level: 2 })).toHaveText('32 confirmed · 1 waitlisted')
      const ledger = await report(request, 'last-seat')
      expect(ledger.timeline.filter(row => row.event.rightId === 'R23').map(row => row.terminalId)).toEqual([owner])
      expect(ledger).toMatchObject({ requests: 33, waitlisted: 1, confirmed: 32 })
      await first.goto('/recovery')
      const journal = first.getByRole('table', { name: 'Terminal timeline' })
      await expect(journal).toContainText('OPERATION ACKNOWLEDGED')
      await expect(journal).toContainText('BOOKING REQUESTED')
      await expect(journal).toContainText('RESOURCES ALLOCATED')
      await first.getByRole('button', { name: 'Replay from start' }).click()
      await expect(journal.locator('tbody tr')).toHaveCount(0)
      await first.getByRole('button', { name: 'Next' }).click()
      await expect(journal).toContainText('TERMINAL PROVISIONED')
      await first.getByRole('button', { name: 'End' }).click()
      await first.getByLabel('Incident').selectOption({ index: 1 })
      await expect(journal).toContainText('CONNECTIVITY LOST')
      await expect(journal).not.toContainText('TERMINAL PROVISIONED')
      await page.getByRole('button', { name: 'Sign out' }).click()
      await expect(page.getByLabel('Operator code')).toBeVisible()
    } finally {
      await Promise.all([a.close(), b.close()])
    }
  })
}

test('live three-branch dashboard reads only authenticated server observations', async ({ page, request }) => {
  await setup(request, 'two-terminals')
  await signIn(page)
  await expect(page.getByRole('table', { name: 'Branch status' })).toContainText('Amman')
  await expect(page.getByRole('table', { name: 'Branch status' })).toContainText('Unknown')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('0 confirmed · 0 waitlisted')
  await page.getByLabel('Dataset').selectOption('two-terminals')
  await expect(page.getByRole('table', { name: 'Branch status' })).toContainText('6')
  await expect(page.getByRole('table', { name: 'Branch status' })).toContainText('4')
})

test('replays actual synchronized requests as an isolated alternative', async ({ browser, page, request }) => {
  const scope = await setup(request, 'two-terminals')
  const profiles = await Promise.all(['A', 'B'].map(async name => {
    const context = await browser.newContext()
    const terminal = await context.newPage()
    await activate(terminal, await enrollment(request, 'two-terminals', name, scope))
    return terminal
  }))
  try {
    const [a, b] = profiles
    await a!.getByRole('button', { name: 'Confirm booking' }).click()
    for (let index = 0; index < 5; index++) {
      await b!.getByRole('button', { name: index < 4 ? 'Confirm booking' : 'Add to waitlist' }).click()
      await expect(b!.getByRole('table', { name: 'Recent activity' }).locator('tbody tr')).toHaveCount(index + 1)
    }
    await expect.poll(async () => (await report(request, 'two-terminals')).requests).toBe(6)
    await signIn(page)
    await page.getByLabel('Dataset').selectOption('two-terminals')
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('5 confirmed · 1 waitlisted')
    await expect(page.getByRole('table', { name: 'Branch status' })).toContainText('Up to date')
    await page.getByRole('button', { name: 'Replay recorded demand with equal allocation' }).click()
    await expect(page.getByText('Simulation · A 5 · B 5 · 6 confirmed, 0 stranded')).toBeVisible()
    expect(await report(request, 'two-terminals')).toMatchObject({ requests: 6, confirmed: 5, waitlisted: 1 })
  } finally {
    await Promise.all(profiles.map(tab => tab.context().close()))
  }
})
