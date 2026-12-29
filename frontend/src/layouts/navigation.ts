import { History, Network, Store, Zap, type LucideIcon } from 'lucide-react'
import type { Route } from '../app/router'

export interface Destination {
  readonly route: Route
  readonly label: string
  readonly short: string
  /** Where the page belongs in the life of an outage. */
  readonly moment: string
  readonly icon: LucideIcon
}

export const destinations: readonly Destination[] = [
  { route: '/dashboard', label: 'Command Center', short: 'Command', moment: '', icon: Network },
  { route: '/crash-test', label: 'Crash Test', short: 'Crash Test', moment: 'Before', icon: Zap },
  { route: '/terminal', label: 'Business Terminal', short: 'Terminal', moment: 'During', icon: Store },
  { route: '/recovery', label: 'Recovery Center', short: 'Recovery', moment: 'After', icon: History },
]
