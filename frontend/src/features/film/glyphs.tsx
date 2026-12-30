import { mix, rgba } from './motion'

/** The approved film palette. Everything else is an opacity or blend of these four. */
export const MIDNIGHT = '#080F14'
export const WHITE = '#F4F7F5'
export const TEAL = '#50E3C2'
export const AMBER = '#FFA363'

export const color = {
  line: rgba(WHITE, 0.22),
  soft: rgba(WHITE, 0.62),
  faint: rgba(WHITE, 0.4),
  land: mix(MIDNIGHT, TEAL, 0.17),
  landEdge: mix(MIDNIGHT, TEAL, 0.5),
  waitingFill: mix(MIDNIGHT, AMBER, 0.13),
  idleFill: mix(MIDNIGHT, AMBER, 0.24),
} as const

/** Central server, drawn around its center. `tone` 0 is connected, 1 is unreachable. */
export function ServerGlyph({ tone, blueprint = false }: { tone: number; blueprint?: boolean }) {
  const stroke = blueprint ? rgba(TEAL, 0.75) : rgba(WHITE, 0.9)
  const led = mix(TEAL, AMBER, tone)
  const dash = blueprint ? '7 6' : undefined
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <rect x={-64} y={-46} width={128} height={92} rx={14} fill={MIDNIGHT} stroke={stroke} strokeWidth={2.5} strokeDasharray={dash} />
      {[-20, 0, 20].map(y => (
        <g key={y}>
          <line x1={-12} x2={40} y1={y} y2={y} stroke={blueprint ? rgba(TEAL, 0.5) : rgba(WHITE, 0.45)} strokeWidth={2.5} />
          <circle cx={-34} cy={y} r={5} fill={led} />
        </g>
      ))}
    </g>
  )
}

/** A ticket booth: awning, ticket window and door. Drawn around its center. */
export function BoothGlyph({ tone }: { tone: number }) {
  const stroke = mix(WHITE, AMBER, tone, 0.9)
  const scallops = Array(6).fill('a12 11 0 0 0 24 0').join(' ')
  return (
    <g fill="none" stroke={stroke} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
      <line x1={-84} x2={84} y1={48} y2={48} stroke={rgba(WHITE, 0.25)} />
      <rect x={-62} y={-30} width={124} height={78} rx={4} fill={MIDNIGHT} />
      <rect x={-48} y={-14} width={48} height={32} rx={3} />
      <line x1={-54} x2={6} y1={22} y2={22} />
      <rect x={14} y={-14} width={34} height={62} rx={3} />
      <circle cx={42} cy={18} r={2.2} fill={stroke} stroke="none" />
      <path d={`M-72 -48 H72 V-36 H-72 Z`} fill={MIDNIGHT} />
      <path d={`M-72 -36 ${scallops}`} />
    </g>
  )
}

/** A customer. Head and shoulders, about 22 pixels tall. */
export function PersonGlyph({ fill }: { fill: string }) {
  return (
    <g fill={fill}>
      <circle cx={0} cy={-8} r={6} />
      <path d="M-10 11 C-10 2 -6 -0.5 0 -0.5 C6 -0.5 10 2 10 11 Z" />
    </g>
  )
}

/** A confirmed booking, shown above a booth after the server replies. */
export function CheckBadge() {
  return (
    <g>
      <circle r={17} fill={TEAL} />
      <path d="M-7 0.5 L-2 5.5 L7.5 -5" fill="none" stroke={MIDNIGHT} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  )
}

/** Small inline icons for chips and labels, in a 24-unit box. */
export function Icon({ name }: { name: 'offline' | 'online' | 'rewind' | 'check' | 'branch' | 'ticket' | 'customers' }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <svg viewBox="0 0 24 24" className="film-icon" aria-hidden="true">
      {name === 'offline' && <g {...common}><path d="M2 2l20 20" /><path d="M8.5 16.4a5 5 0 0 1 7 0" /><path d="M5 12.9a10 10 0 0 1 5.2-2.7" /><path d="M19 12.9a10 10 0 0 0-2.3-1.7" /><path d="M2 8.8a15 15 0 0 1 4.2-2.6" /><path d="M10.7 5.1A15 15 0 0 1 22 8.8" /><circle cx="12" cy="20" r="0.6" fill="currentColor" /></g>}
      {name === 'online' && <g {...common}><path d="M5 12.6a10 10 0 0 1 14 0" /><path d="M2 8.8a15 15 0 0 1 20 0" /><path d="M8.5 16.4a5 5 0 0 1 7 0" /><circle cx="12" cy="20" r="0.6" fill="currentColor" /></g>}
      {name === 'rewind' && <g {...common}><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" /><path d="M3 3v5h5" /></g>}
      {name === 'check' && <g {...common}><path d="M20 6 9 17l-5-5" /></g>}
      {name === 'branch' && <g {...common}><path d="M3 9h18l-1.5-5h-15Z" /><path d="M5 9v11h14V9" /><path d="M10 20v-6h4v6" /></g>}
      {name === 'ticket' && <g {...common}><path d="M3 8a2 2 0 0 0 0 8v3h18v-3a2 2 0 0 1 0-8V5H3Z" /><path d="M13 5v2M13 11v2M13 17v2" /></g>}
      {name === 'customers' && <g {...common}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M18.5 14.5a6.5 6.5 0 0 1 3 5.5" /></g>}
    </svg>
  )
}
