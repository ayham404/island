import { afterEach, expect, it, vi } from 'vitest'
import { checkHealth } from './health'

afterEach(() => vi.unstubAllGlobals())

it('checks the live API without a cached response', async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ status: 'ok' }))
  vi.stubGlobal('fetch', request)
  expect(await checkHealth()).toBe('online')
  expect(request).toHaveBeenCalledWith('/api/v1/health', expect.objectContaining({ cache: 'no-store' }))
})

it.each([
  ['server error', Response.json({ status: 'ok' }, { status: 503 })],
  ['HTML fallback', new Response('<html>')],
  ['unexpected payload', Response.json({ status: 'unknown' })],
])('reports unavailable for %s', async (_, response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
  expect(await checkHealth()).toBe('unavailable')
})

it('reports unavailable when the network fails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network error')))
  expect(await checkHealth()).toBe('unavailable')
})
