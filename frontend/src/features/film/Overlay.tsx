import type { CSSProperties, ReactNode } from 'react'
import { hexPath } from '../../components/network/lattice'
import { AMBER, color, Icon, TEAL } from './glyphs'
import { delivery, results } from './model'
import { clamp, ease, lerp, presence, span } from './motion'
import { cue, scenes, type Provenance } from './timeline'

type Hero = 'zero' | 'problem' | 'gain'

interface Line {
  readonly start: number
  readonly end: number
  readonly title?: string
  readonly hero?: Hero
  readonly sub?: string
  readonly subs?: readonly { start: number; end: number; text: string }[]
}

/** One message at a time. Each line holds long enough to read aloud slowly. */
export const lines: readonly Line[] = [
  { start: 0.15, end: 3.3, title: 'Three branches. One booking system.', sub: 'Every booking goes through the central server.' },
  { start: 3.5, end: 5.0, title: 'Then the internet goes down.' },
  { start: 5.05, end: 6.95, title: 'Without ISLAND, bookings stop.', sub: 'Customers are left waiting.' },
  {
    start: 7.05, end: 13.5, title: 'With ISLAND, branches keep selling.', subs: [
      { start: 7.2, end: 9.25, text: 'Before an outage, each branch receives its own tickets.' },
      { start: 9.3, end: 13.5, text: 'No internet needed. Each branch sells only its own tickets.' },
    ],
  },
  { start: 13.7, end: 15.9, title: 'Back online. Everything syncs.', sub: 'A booking sent twice is counted once.' },
  { start: 16.0, end: 17.45, hero: 'zero', sub: 'Every offline booking reached the server.' },
  { start: 18.15, end: 21.35, title: 'Crash-test a copy of your business.', sub: 'Your real business keeps running.' },
  { start: 21.55, end: 25.4, title: 'Find the problem before it happens.', sub: 'A busy day: most customers go to Amman.' },
  { start: 25.55, end: 27.3, hero: 'problem', sub: 'Enough tickets. Wrong places.' },
  { start: 27.5, end: 31.8, title: 'Same tickets. Better preparation.', sub: 'Move tickets to Amman. Replay the same customers.' },
  { start: 31.95, end: 34.3, hero: 'gain' },
]

function Words({ text, t, start }: { text: string; t: number; start: number }) {
  return text.split(' ').map((word, i) => {
    const k = ease.out(span(t, start + i * 0.05, start + i * 0.05 + 0.7))
    return <span key={i} className="film-word-unit" style={{ opacity: k, transform: `translateY(${lerp(0.32, 0, k)}em)` }}>{word}{' '}</span>
  })
}

function count(t: number, start: number, from: number, to: number, duration = 0.8) {
  return Math.round(lerp(from, to, ease.out(span(t, start, start + duration))))
}

function HeroBlock({ hero, t, start }: { hero: Hero; t: number; start: number }) {
  const rise = (delay: number): CSSProperties => {
    const k = ease.out(span(t, start + delay, start + delay + 0.7))
    return { opacity: k, transform: `translateY(${lerp(26, 0, k)}px)` }
  }
  if (hero === 'zero') {
    return (
      <div className="film-hero" data-tone="teal">
        <div className="film-figure" style={rise(0)}><b>{delivery.duplicateBookings}</b><span>duplicate<br />bookings</span></div>
      </div>
    )
  }
  if (hero === 'problem') {
    return (
      <div className="film-hero" data-tone="amber">
        <div className="film-figure" style={rise(0)}><b>{count(t, start, 0, results.waiting)}</b><span>customers<br />waiting</span></div>
        <div className="film-figure" style={rise(0.18)}><b>{count(t, start + 0.18, 0, results.unused)}</b><span>tickets<br />unused</span></div>
      </div>
    )
  }
  const plus = ease.back(span(t, cue.plus, cue.plus + 0.55))
  const note = ease.out(span(t, cue.plus + 0.25, cue.plus + 0.85))
  return (
    <>
      <div className="film-hero" data-tone="teal">
        <div className="film-figure" style={rise(0)}>
          <b className="film-before">{results.before}</b>
          <i className="film-arrow" aria-hidden="true">→</i>
          <b>{count(t, start + 0.15, results.before, results.after, 0.9)}</b>
          <span>bookings<br />confirmed</span>
        </div>
      </div>
      <div className="film-gain-row">
        <p className="film-gain" style={{ opacity: clamp(plus * 1.4), transform: `scale(${lerp(0.86, 1, plus)})` }}>+{results.gain} customers served</p>
        <p className="film-sub-inline" style={{ opacity: note }}>Same {results.tickets} tickets. Same {results.customers} customers.</p>
      </div>
    </>
  )
}

function Editorial({ t, clean }: { t: number; clean: boolean }) {
  return lines.map(line => {
    const k = presence(t, line.start, line.end, 0.5, 0.35)
    if (k <= 0.001) return null
    const leaving = ease.inOut(span(t, line.end - 0.35, line.end))
    const subs = line.subs ?? (line.sub ? [{ start: line.start + 0.3, end: line.end, text: line.sub }] : [])
    return (
      <div key={line.start} className="film-line" style={{ opacity: leaving ? 1 - leaving : 1, transform: `translateY(${lerp(0, -18, leaving)}px)` }}>
        {line.title && !clean && <h1 className="film-title"><Words text={line.title} t={t} start={line.start} /></h1>}
        {line.hero && <HeroBlock hero={line.hero} t={t} start={line.start} />}
        {!clean && <div className="film-subs">
          {subs.map(sub => {
            const s = presence(t, sub.start, sub.end, 0.55, 0.3)
            return s > 0.001 && <p key={sub.start} className="film-sub" style={{ opacity: s, transform: `translateY(${lerp(14, 0, ease.out(span(t, sub.start, sub.start + 0.6)))}px)` }}>{sub.text}</p>
          })}
        </div>}
      </div>
    )
  })
}

interface Chip { start: number; end: number; text: string; tone: 'amber' | 'teal' | 'white'; icon: Parameters<typeof Icon>[0]['name']; slot: number; dashed?: boolean }

const chips: readonly Chip[] = [
  { start: cue.cut + 0.1, end: cue.rewind[0], text: 'Internet offline', tone: 'amber', icon: 'offline', slot: 0 },
  { start: cue.rewind[0], end: cue.recut, text: 'Before the outage', tone: 'white', icon: 'rewind', slot: 0 },
  { start: cue.recut, end: cue.restore, text: 'Internet offline', tone: 'amber', icon: 'offline', slot: 0 },
  { start: cue.sell[0] + 0.1, end: cue.restore, text: 'Bookings continue', tone: 'teal', icon: 'check', slot: 1 },
  { start: cue.restore, end: cue.copy[0] + 0.2, text: 'Internet restored', tone: 'teal', icon: 'online', slot: 0 },
  { start: cue.simCut, end: cue.reset[0], text: 'Simulated internet outage', tone: 'amber', icon: 'offline', slot: 0, dashed: true },
  { start: cue.reset[0], end: cue.replay[0], text: 'Before the outage · new split', tone: 'white', icon: 'rewind', slot: 0, dashed: true },
  { start: cue.replay[0], end: cue.converge[0], text: 'Same simulated outage', tone: 'amber', icon: 'offline', slot: 0, dashed: true },
]

function Chips({ t }: { t: number }) {
  return chips.map(chip => {
    const k = presence(t, chip.start, chip.end, 0.35, 0.25)
    return k > 0.001 && (
      <p key={chip.start + chip.text} className="film-chip" data-tone={chip.tone} data-dashed={chip.dashed || undefined}
        style={{ top: 368 + chip.slot * 58, opacity: k, transform: `translateX(${lerp(-14, 0, ease.out(span(t, chip.start, chip.start + 0.5)))}px)` }}>
        <Icon name={chip.icon} />{chip.text}
      </p>
    )
  })
}

const provenanceText: Readonly<Record<Exclude<Provenance, null>, string>> = {
  illustration: 'Illustration · synthetic data',
  concept: 'Concept preview · sample data, not a live import',
  simulation: 'Simulation · results calculated by the ISLAND engine',
}

/** Consecutive scenes with the same disclosure share one label, so it never blinks. */
const provenanceRanges = scenes.reduce<{ kind: Exclude<Provenance, null>; start: number; end: number }[]>((ranges, scene) => {
  if (!scene.provenance) return ranges
  const last = ranges.at(-1)
  if (last && last.kind === scene.provenance && last.end === scene.start) last.end = scene.end
  else ranges.push({ kind: scene.provenance, start: scene.start, end: scene.end })
  return ranges
}, [])

function Fade({ t, start, end, children, className, fadeIn = 0.5, fadeOut = 0.4 }: {
  t: number; start: number; end: number; children: ReactNode; className: string; fadeIn?: number; fadeOut?: number
}) {
  const k = presence(t, start, end, fadeIn, fadeOut)
  return k > 0.001 ? <div className={className} style={{ opacity: k }}>{children}</div> : null
}

function DataCard({ t }: { t: number }) {
  const [start, end] = cue.card
  const k = presence(t, start, end, 0.5, 0.35)
  if (k <= 0.001) return null
  const enter = ease.out(span(t, start, start + 0.7))
  const exit = ease.inOut(span(t, end - 0.35, end))
  const rows = [
    { icon: 'branch', value: 3, label: 'branches' },
    { icon: 'ticket', value: results.tickets, label: 'tickets' },
    { icon: 'customers', value: results.customers, label: 'customers' },
  ] as const
  return (
    <section className="film-card" style={{ opacity: k, transform: `translateX(${lerp(-40, 0, enter) - 40 * exit}px)` }}>
      <p className="film-card-badge">Concept preview</p>
      <h2>Sample business data</h2>
      {rows.map((row, i) => {
        const r = ease.out(span(t, start + 0.25 + i * 0.14, start + 0.85 + i * 0.14))
        return (
          <p key={row.label} className="film-card-row" style={{ opacity: r, transform: `translateY(${lerp(16, 0, r)}px)` }}>
            <Icon name={row.icon} /><b>{row.value}</b><span>{row.label}</span>
          </p>
        )
      })}
    </section>
  )
}

const legendShape = hexPath(24, 0.95)

function LegendCell({ kind }: { kind: 'free' | 'booked' | 'waiting' }) {
  const paint = kind === 'free' ? { fill: color.land, stroke: color.landEdge, strokeWidth: 1.3 }
    : kind === 'booked' ? { fill: TEAL, stroke: TEAL, strokeWidth: 1.3 } : { fill: color.waitingFill, stroke: AMBER, strokeWidth: 1.8 }
  return <svg viewBox="-15 -15 30 30" className="film-legend-cell" aria-hidden="true"><path d={legendShape} {...paint} /></svg>
}

function Wordmark({ t }: { t: number }) {
  const letters = 'ISLAND'.split('')
  const tag = ease.out(span(t, cue.tagline[0], cue.tagline[1] + 0.3))
  if (t < cue.word[0]) return null
  return (
    <div className="film-brand">
      <p className="film-wordmark" aria-label="ISLAND">
        {letters.map((letter, i) => {
          const k = ease.out(span(t, cue.word[0] + i * 0.07, cue.word[0] + i * 0.07 + 0.65))
          return <span key={i} style={{ opacity: k, transform: `translateY(${lerp(0.22, 0, k)}em)` }}>{letter}</span>
        })}
      </p>
      <p className="film-tagline" style={{ opacity: tag, transform: `translateY(${lerp(16, 0, tag)}px)` }}>Crash-test your business before reality does.</p>
    </div>
  )
}

export function Overlay({ t, clean = false }: { t: number; clean?: boolean }) {
  return (
    <div className="film-overlay">
      <Fade t={t} start={0.2} end={cue.copy[0]} className="film-chapter">Offline business continuity</Fade>
      <Fade t={t} start={cue.copy[0] + 0.2} end={cue.converge[0]} className="film-chapter">Business Crash Test</Fade>
      <Editorial t={t} clean={clean} />
      <Chips t={t} />
      <Fade t={t} start={cue.resend[1]} end={cue.resend[1] + 1.25} fadeIn={0.25} className="film-tag">Already counted</Fade>
      <Fade t={t} start={cue.copy[0] + 0.55} end={cue.converge[0]} className="film-inset-label">Real business</Fade>
      <Fade t={t} start={cue.copy[0] + 0.7} end={cue.converge[0]} className="film-inset-status">Running normally</Fade>
      <DataCard t={t} />
      <Fade t={t} start={cue.distribute[1] - 0.3} end={cue.converge[0]} className="film-legend">
        <span><LegendCell kind="free" />Ticket</span><span><LegendCell kind="booked" />Booking</span><span><LegendCell kind="waiting" />Waiting customer</span>
      </Fade>
      {provenanceRanges.map(range => (
        <Fade key={range.start} t={t} start={range.start} end={range.end} fadeIn={0.4} fadeOut={0.3} className="film-provenance">
          {provenanceText[range.kind]}
        </Fade>
      ))}
      <Wordmark t={t} />
    </div>
  )
}
