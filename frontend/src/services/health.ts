import type { Connectivity } from '../types/services'

export async function checkHealth(signal?: AbortSignal): Promise<Exclude<Connectivity, 'checking'>> {
  const timeout = AbortSignal.timeout(3000)
  try {
    const response = await fetch('/api/v1/health', {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!response.ok) return 'unavailable'
    const body: unknown = await response.json()
    return body && typeof body === 'object' && 'status' in body && body.status === 'ok'
      ? 'online'
      : 'unavailable'
  } catch {
    return 'unavailable'
  }
}
