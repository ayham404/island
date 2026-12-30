import { useSyncExternalStore } from 'react'

export const routes = ['/dashboard', '/last-seat', '/crash-test', '/terminal', '/rescue', '/recovery', '/present', '/film'] as const
export type Route = (typeof routes)[number]

const changed = 'island:navigate'

/** The root opens the Command Center. Anything unknown returns null. */
export function resolveRoute(pathname: string): Route | null {
  const path = pathname.replace(/\/+$/, '') || '/dashboard'
  return routes.find(route => route === path) ?? null
}

export function navigate(route: Route): void {
  if (window.location.pathname === route) return
  window.history.pushState(null, '', route)
  window.scrollTo(0, 0)
  window.dispatchEvent(new Event(changed))
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('popstate', listener)
  window.addEventListener(changed, listener)
  return () => {
    window.removeEventListener('popstate', listener)
    window.removeEventListener(changed, listener)
  }
}

export function useRoute(): Route | null {
  return resolveRoute(useSyncExternalStore(subscribe, () => window.location.pathname))
}
