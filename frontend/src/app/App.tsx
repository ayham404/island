import { lazy, Suspense, useEffect } from 'react'
import { ConnectivityContext, useServerProbe } from '../features/connectivity/connectivity'
import { AppShell } from '../layouts/AppShell'
import { PresentationContext, usePresentationState } from './presentation'
import { RouteLink } from './RouteLink'
import { useRoute, type Route } from './router'
import { enrollmentMarker } from '../offline/database'

const pages: Readonly<Record<Route, ReturnType<typeof lazy>>> = {
  '/dashboard': lazy(() => import('../pages/CommandCenterPage')),
  '/last-seat': lazy(() => import('../pages/LastSeatPage')),
  '/crash-test': lazy(() => import('../pages/CrashTestPage')),
  '/terminal': lazy(() => import('../pages/TerminalPage')),
  '/rescue': lazy(() => import('../pages/RescuePage')),
  '/recovery': lazy(() => import('../pages/RecoveryPage')),
  '/present': lazy(() => import('../pages/PresentPage')),
  '/film': lazy(() => import('../pages/FilmPage')),
}

export function App() {
  const route = useRoute()
  // The talk and the film are self-contained and make no network requests.
  const standalone = route === '/present' || route === '/film'
  const connection = useServerProbe(!standalone)
  const presentation = usePresentationState()
  const Page = route && pages[route]

  useEffect(() => {
    if (window.location.pathname === '/') window.history.replaceState(null, '', '/dashboard')
  }, [])
  useEffect(() => {
    if (route !== '/present' && route !== '/film' && localStorage.getItem(enrollmentMarker)) {
      void import('../services/terminal').then(({ terminalService }) => terminalService.start())
    }
  }, [route])

  // Presentation belongs to one page. Browser navigation leaves it.
  const { presenting, exit } = presentation
  useEffect(() => {
    if (presenting && route !== '/crash-test') exit()
  }, [presenting, exit, route])

  return (
    <ConnectivityContext value={connection}>
      <PresentationContext value={presentation}>
        <AppShell route={route}>
          {Page ? (
            <Suspense fallback={<p className="m-auto text-soft">Loading…</p>}><Page /></Suspense>
          ) : (
            <div className="m-auto grid justify-items-center gap-4 p-6 text-center">
              <h2 className="text-xl font-semibold">There is nothing at this address.</h2>
              <RouteLink to="/dashboard" className="button" data-kind="secondary">Open Command Center</RouteLink>
            </div>
          )}
        </AppShell>
      </PresentationContext>
    </ConnectivityContext>
  )
}
