import { expect, test } from '@playwright/test'
import { book, disconnect, loadService, provisionPair, recent, reconnect, replay, report } from './terminal-harness'

test('two independent terminals spend six and four rights, reload offline and recover automatically', async ({ browser, request }) => {
  const { pages, scope, terminals } = await provisionPair(browser, request, 'two-terminals')
  try {
    await Promise.all(pages.map(disconnect))
    await Promise.all(pages.map(async (page, index) => {
      const count = index ? 4 : 6
      const events = await Promise.all(Array.from({ length: 7 }, () =>
        book(page, { businessEventId: scope.businessEventId })))
      expect(events.filter(row => row.event.outcome === 'confirmed')).toHaveLength(count)
      expect(events.filter(row => row.event.outcome === 'waitlisted')).toHaveLength(7 - count)
      expect(events.every(row => row.offline && row.status === 'pending')).toBe(true)
      const state = await loadService(page, true)
      expect(state).toMatchObject({ state: 'OFFLINE_READY', remainingRights: 0, pendingCount: 7 })
      const rows = await recent(page)
      expect(rows.map(row => row.operationId).sort()).toEqual(events.map(row => row.operationId).sort())
      expect(await page.evaluate(() => window.island.survivalService.getEstimate())).toMatchObject({ minutes: 0 })
      expect(await page.evaluate(() => window.island.bookingService.getWaitlistedRequests())).toHaveLength(7 - count)
    }))
    expect((await report(request, 'two-terminals')).requests).toBe(0)
    await Promise.all(pages.map(reconnect))
    for (const page of pages) {
      expect((await recent(page)).every(row => row.status === 'synced' && row.receivedAt)).toBe(true)
      const timeline = await page.evaluate(() => window.island.recoveryService.getTimeline())
      expect(timeline.map(row => row.type)).toEqual(expect.arrayContaining([
        'ISLAND_MODE_ACTIVATED', 'OFFLINE_BOOKING_CONFIRMED', 'RESOURCE_EXHAUSTED',
        'CONNECTIVITY_RESTORED', 'SYNC_PROGRESS', 'OPERATION_ACKNOWLEDGED', 'SYNC_COMPLETED',
      ]))
      await page.evaluate(() => window.island.syncService.synchronize())
    }
    await replay(request, terminals)
    await replay(request, terminals)
    const result = await report(request, 'two-terminals')
    expect(result).toMatchObject({ requests: 14, confirmed: 10, waitlisted: 4, rejected: 0, duplicate: 28 })
    expect(new Set(result.timeline.map(entry => entry.event.eventId)).size).toBe(14)
    expect(new Set(result.timeline.filter(entry => entry.event.rightId).map(entry => entry.event.rightId)).size).toBe(10)
  } finally {
    await Promise.all(pages.map(page => page.context().close()))
  }
})

for (const owner of ['A', 'B'] as const) {
  test(`The Last Seat offline challenge with ${owner} as exclusive owner`, async ({ browser, request }) => {
    const { pages, scope, terminals } = await provisionPair(browser, request, 'last-seat', owner)
    try {
      const initial = await report(request, 'last-seat')
      expect(initial.confirmed).toBe(31)
      expect(initial.inventory).toHaveLength(32)
      expect(initial.inventory?.filter(item => !item.booked)).toEqual([{ rightId: 'R23', label: '6C', booked: false }])
      const seat = initial.inventory!.find(item => item.label === '6C')!
      const winner = owner === 'A' ? 0 : 1
      await Promise.all(pages.map(disconnect))
      const bookings = await Promise.all(pages.map(async (page, index) => {
        const seats = await page.evaluate(() => window.island.terminalService.getSeatAvailability())
        expect(seats.filter(item => item.state === 'BOOKED')).toHaveLength(31)
        expect(seats.find(item => item.label === '6C')).toMatchObject({
          state: index === winner ? 'LOCAL_AVAILABLE' : 'REMOTE_UNKNOWN', locallyConfirmable: index === winner,
        })
        return book(page, {
          businessEventId: scope.businessEventId, requestedResourceId: seat.rightId,
          passengerDisplayName: 'Demo Passenger ' + (index + 1),
        })
      }))
      expect(bookings[winner]).toMatchObject({
        terminalId: owner, resourceId: seat.rightId, resourceLabel: '6C', offline: true,
        event: { outcome: 'confirmed' },
      })
      expect(bookings[1 - winner]).toMatchObject({
        resourceId: null, requestedResourceId: seat.rightId, resourceLabel: '6C',
        event: { outcome: 'waitlisted' },
      })
      await Promise.all(pages.map(async (page, index) => {
        const state = await loadService(page, true)
        expect(state).toMatchObject({ pendingCount: 1, remainingRights: 0, flight: { flightNumber: 'IS-101' } })
        expect(await recent(page)).toEqual([bookings[index]])
        const seats = await page.evaluate(() => window.island.terminalService.getSeatAvailability())
        expect(seats.find(row => row.label === '6C')).toMatchObject({
          state: index === winner ? 'LOCAL_CONSUMED' : 'REMOTE_UNKNOWN',
          locallyConfirmable: false, waitlistedRequests: index === winner ? 0 : 1,
        })
      }))
      expect((await report(request, 'last-seat')).confirmed).toBe(31)
      await Promise.all(pages.map(reconnect))
      for (const page of pages) {
        await page.evaluate(async () => {
          await window.island.syncService.synchronize()
          await window.island.syncService.retry()
        })
      }
      await replay(request, terminals)
      await replay(request, terminals)
      const final = await report(request, 'last-seat')
      expect(final).toMatchObject({ requests: 33, confirmed: 32, waitlisted: 1, rejected: 0, duplicate: 4 })
      const confirmations = final.timeline.filter(row => row.event.rightId === seat.rightId)
      expect(confirmations).toHaveLength(1)
      expect(confirmations[0]?.terminalId).toBe(owner)
      expect(final.timeline.filter(row => row.event.outcome === 'waitlisted')[0]?.event.requestedRightId).toBe(seat.rightId)
      expect(new Set(final.timeline.filter(row => row.event.rightId).map(row => row.event.rightId)).size).toBe(32)
      expect(JSON.stringify(final)).not.toContain('Demo Passenger')
    } finally {
      await Promise.all(pages.map(page => page.context().close()))
    }
  })
}
