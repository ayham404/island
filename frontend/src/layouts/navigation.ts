import { Armchair, History, LifeBuoy, Network, Store, Zap, type LucideIcon } from 'lucide-react'
import type { Route } from '../app/router'

export interface Destination {
  readonly route: Route
  readonly label: string
  readonly short: string
  /** Where the page belongs in the life of an outage. */
  readonly moment: string
  readonly icon: LucideIcon
  /** Left out of the phone bar, which fits five. */
  readonly wideOnly?: true
}

export const destinations: readonly Destination[] = [
  { route: '/dashboard', label: 'Command Center', short: 'Command', moment: '', icon: Network },
  { route: '/last-seat', label: 'The Last Seat', short: 'Last Seat', moment: '', icon: Armchair },
  { route: '/crash-test', label: 'Crash Test', short: 'Crash Test', moment: 'Before', icon: Zap },
  { route: '/terminal', label: 'Business Terminal', short: 'Terminal', moment: 'During', icon: Store },
  { route: '/rescue', label: 'Smart Rescue', short: 'Rescue', moment: 'During', icon: LifeBuoy, wideOnly: true },
  { route: '/recovery', label: 'Recovery Center', short: 'Recovery', moment: 'After', icon: History },
]
