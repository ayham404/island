import { Presentation } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { RouteLink } from '../app/RouteLink'
import { usePresentation } from '../app/presentation'
import type { Route } from '../app/router'
import { IslandMark } from '../components/brand/IslandMark'
import { connectivityLabels, formatClock, useConnectivity } from '../features/connectivity/connectivity'
import { destinations } from './navigation'

function ServerStatus() {
  const { status, lastContact } = useConnectivity()
  return (
    <div className="flex items-center gap-2 text-sm">
      <svg viewBox="0 0 12 12" className={`size-3 ${status === 'online' ? 'text-connected' : status === 'unavailable' ? 'text-offline' : 'text-faint'}`} aria-hidden="true">
        {status === 'online'
          ? <circle cx="6" cy="6" r="4" fill="currentColor" />
          : <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeDasharray={status === 'checking' ? '2 2' : undefined} />}
      </svg>
      <span role="status">{connectivityLabels[status]}</span>
      {status === 'unavailable' && lastContact && (
        <span className="hidden text-soft md:inline">Last contact {formatClock(lastContact)}</span>
      )}
    </div>
  )
}

function Sidebar({ route }: { route: Route | null }) {
  return (
    <aside className="hidden w-16 shrink-0 flex-col border-r border-line bg-surface md:flex 2xl:w-64">
      <RouteLink to="/dashboard" aria-label="ISLAND, open Command Center" className="flex h-16 items-center gap-3 px-4.5 2xl:px-5">
        <IslandMark className="size-7 shrink-0 text-accent" />
        <span className="hidden text-lg font-semibold tracking-[0.16em] 2xl:block">ISLAND</span>
      </RouteLink>
      <nav aria-label="Primary" className="mt-4 flex flex-col gap-1 px-2 2xl:px-3">
        {destinations.map(({ route: to, label, moment, icon: Icon }) => (
          <RouteLink
            key={to} to={to} title={label} aria-label={label} aria-current={route === to ? 'page' : undefined}
            className="group relative flex h-11 items-center justify-center gap-3 rounded-control whitespace-nowrap text-soft transition-colors hover:text-ink aria-[current=page]:bg-raised aria-[current=page]:text-ink 2xl:justify-start 2xl:px-3"
          >
            <Icon className="size-4.5 shrink-0 group-aria-[current=page]:text-accent" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden whitespace-nowrap 2xl:block">{label}</span>
            <span className="ml-auto hidden text-xs text-faint 2xl:block" aria-hidden="true">{moment}</span>
          </RouteLink>
        ))}
      </nav>
      <p className="mt-auto hidden px-5 pb-5 text-sm text-soft 2xl:block">Business Never Stops.</p>
    </aside>
  )
}

function MobileNavigation({ route }: { route: Route | null }) {
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {destinations.filter(item => !item.wideOnly).map(({ route: to, label, short, icon: Icon }) => (
        <RouteLink
          key={to} to={to} aria-label={label} aria-current={route === to ? 'page' : undefined}
          className="flex h-15 flex-col items-center justify-center gap-1 text-xs text-soft aria-[current=page]:text-accent"
        >
          <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />{short}
        </RouteLink>
      ))}
    </nav>
  )
}

interface AppShellProps {
  readonly route: Route | null
  readonly children: ReactNode
}

export function AppShell({ route, children }: AppShellProps) {
  const { presenting } = usePresentation()
  const main = useRef<HTMLElement>(null)
  const visited = useRef(route)
  const deck = route === '/present' || route === '/film'

  // Fetch the talk early, so it opens at once even if the network drops first.
  useEffect(() => { void import('../pages/PresentPage').catch(() => {}) }, [])
  const title = route === '/film' ? 'Product film' : deck ? 'Presentation' : destinations.find(item => item.route === route)?.label ?? 'Page not found'

  useEffect(() => {
    document.title = `${title} · ISLAND`
    // Move focus with the page, but leave it alone on first load.
    if (visited.current !== route) {
      main.current?.focus({ preventScroll: true })
      main.current?.scrollTo(0, 0)
    }
    visited.current = route
  }, [route, title])

  // The guided demo brings its own frame.
  if (deck) return <main ref={main} tabIndex={-1}>{children}</main>

  return (
    <div className="flex min-h-dvh md:h-dvh" data-presenting={presenting || undefined}>
      {!presenting && <Sidebar route={route} />}
      <div className="flex min-w-0 flex-1 flex-col">
        {!presenting && (
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4 md:px-6">
            <IslandMark className="size-6 text-accent md:hidden" />
            <h1 className="font-semibold">{title}</h1>
            <div className="ml-auto flex items-center gap-4">
              <ServerStatus />
              <RouteLink to="/present" className="button hidden! md:inline-flex!" data-kind="secondary"><Presentation aria-hidden="true" />Present</RouteLink>
            </div>
          </header>
        )}
        <main ref={main} tabIndex={-1} className={`flex min-h-0 flex-1 flex-col md:overflow-y-auto ${presenting ? '' : 'pb-16 md:pb-0'}`}>
          {children}
        </main>
      </div>
      {!presenting && <MobileNavigation route={route} />}
    </div>
  )
}
