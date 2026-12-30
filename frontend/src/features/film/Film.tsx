import { AMBER, TEAL, WHITE } from './glyphs'
import { branches, centers } from './model'
import { clamp, ease, lerp, presence, quadPoint, rgba, span, type Point } from './motion'
import { MARK_SCALE, markCenter, markPoint, Network } from './Network'
import { Overlay } from './Overlay'
import { cue, DURATION, sceneAt } from './timeline'

const focal: Point = [960, 668]
const insetCenter: Point = [1600, 214]
const INSET = 0.27

interface View { readonly scale: number; readonly at: Point }

const attr = ({ scale, at }: View) =>
  `translate(${at[0].toFixed(2)} ${at[1].toFixed(2)}) scale(${scale.toFixed(5)}) translate(${-focal[0]} ${-focal[1]})`

const apply = ({ scale, at }: View, [x, y]: Point): Point => [at[0] + (x - focal[0]) * scale, at[1] + (y - focal[1]) * scale]

/** A slow push during the first chapter. The real business then becomes a small live inset. */
function realView(t: number): View & { inset: number } {
  const push = 0.965 + 0.035 * ease.inOut(span(t, 0, 3.6)) +
    0.016 * ease.inOut(span(t, cue.recut, cue.sell[1])) - 0.016 * ease.inOut(span(t, cue.restore, cue.zero + 1))
  const inset = ease.inOut(span(t, cue.copy[0], cue.copy[1]))
  const scale = Math.exp(lerp(Math.log(push), Math.log(INSET), inset))
  return { scale, inset, at: [lerp(focal[0], insetCenter[0], inset), lerp(focal[1], insetCenter[1], inset)] }
}

/** The copy steps aside for the sample data, then takes the stage for the test. */
function copyView(t: number): View {
  const aside = ease.inOut(span(t, cue.shift[0], cue.shift[1])) * (1 - ease.inOut(span(t, cue.center[0], cue.center[1])))
  const push = ease.inOut(span(t, cue.simSell[0] + 0.2, cue.findings)) * (1 - ease.inOut(span(t, cue.reset[0], cue.reset[1] + 0.2)))
  return {
    scale: lerp(1, 0.8, aside) * (1 + 0.022 * push),
    at: [focal[0] + lerp(0, 205, aside) - 18 * push, focal[1] + lerp(0, 36, aside)],
  }
}

const cardOrigin: Point = [540, 650]

function Stream({ t, view }: { t: number; view: View }) {
  const [start, end] = cue.stream
  const guide = presence(t, start - 0.15, end + 0.25, 0.4, 0.4)
  if (guide <= 0.001) return null
  return (
    <g>
      {branches.map(({ id }, b) => {
        const target = apply(view, centers[id]!)
        const control: Point = [lerp(cardOrigin[0], target[0], 0.5), Math.min(cardOrigin[1], target[1]) - 70]
        const path = `M${cardOrigin[0]} ${cardOrigin[1]}Q${control[0].toFixed(1)} ${control[1].toFixed(1)} ${target[0].toFixed(1)} ${target[1].toFixed(1)}`
        return (
          <g key={id}>
            <path d={path} fill="none" stroke={rgba(TEAL, 0.2 * guide)} strokeWidth={1.6} strokeDasharray="3 7" />
            {Array.from({ length: 10 }, (_, j) => {
              const depart = start + b * 0.07 + j * 0.09
              const u = span(t, depart, depart + 0.55)
              if (u <= 0 || u >= 1) return null
              const [x, y] = quadPoint(cardOrigin, control, target, ease.inOut(u))
              return <circle key={j} cx={x} cy={y} r={4.2} fill={TEAL} opacity={clamp(u * 6) * (1 - span(u, 0.85, 1))} />
            })}
          </g>
        )
      })}
    </g>
  )
}

/** Frame around the live inset of the real business. */
function InsetFrame({ view, t }: { view: View & { inset: number }; t: number }) {
  const k = ease.out(span(view.inset, 0.6, 1)) * (1 - span(t, cue.converge[0], cue.converge[0] + 0.5))
  if (k <= 0.001) return null
  const [x0, y0] = apply(view, [282, 362])
  const [x1, y1] = apply(view, [1640, 990])
  return <rect x={x0 - 14} y={y0 - 14} width={x1 - x0 + 28} height={y1 - y0 + 28} rx={18} fill="none" stroke={rgba(WHITE, 0.16 * k)} strokeWidth={1.5} />
}

/** The ISLAND mark from the product, drawn as the cells settle into its core. */
function Mark({ t }: { t: number }) {
  if (t < cue.core[0]) return null
  const core = ease.out(span(t, cue.core[0], cue.core[1]))
  const outline = ease.inOut(span(t, cue.outline[0], cue.outline[1]))
  const link = ease.back(span(t, cue.link[0], cue.link[1]))
  const [cx, cy] = markCenter
  const from = markPoint(14.5, 17)
  const to = markPoint(25.2, 6)
  const linkAt = [lerp(from[0], to[0], ease.out(span(t, cue.link[0], cue.link[1]))), lerp(from[1], to[1], ease.out(span(t, cue.link[0], cue.link[1])))]
  return (
    <g>
      <g transform={`translate(${cx} ${cy}) scale(${MARK_SCALE}) translate(-16.35 -15.5)`}>
        <path d="M25 13.6V23L14.5 29 4 23V11L14.5 5l1.6.9" fill="none" stroke={TEAL} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"
          pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - outline} opacity={outline > 0 ? 1 : 0} />
        <g transform={`translate(14.5 17) scale(${lerp(0.72, 1, core).toFixed(4)}) translate(-14.5 -17)`}>
          <path d="M14.5 10.9 19.8 14v6l-5.3 3.1L9.2 20v-6Z" fill={TEAL} opacity={core} />
        </g>
      </g>
      {link > 0 && (
        <g transform={`translate(${linkAt[0]!.toFixed(2)} ${linkAt[1]!.toFixed(2)}) scale(${(MARK_SCALE * clamp(link, 0, 1.2)).toFixed(4)}) translate(-25.2 -6)`}>
          <path d="M25.2 2 28.7 4v4l-3.5 2-3.5-2V4Z" fill={TEAL} />
        </g>
      )}
    </g>
  )
}

/** The whole film at one moment. A pure function of time. */
export function Film({ time, clean = false }: { time: number; clean?: boolean }) {
  const t = clamp(time, 0, DURATION)
  const real = realView(t)
  const copy = copyView(t)
  const realFade = 1 - ease.inOut(span(t, cue.converge[0], cue.converge[0] + 0.5))
  const copyIn = ease.out(span(t, cue.copy[0] + 0.25, cue.copy[0] + 0.8))
  const copyRise = lerp(14, 0, ease.out(span(t, cue.copy[0], cue.copy[1])))
  return (
    <div className="film" data-scene={sceneAt(t).id}>
      <svg className="film-world" viewBox="0 0 1920 1080" aria-hidden="true">
        {realFade > 0.001 && (
          <g opacity={realFade}>
            <InsetFrame view={real} t={t} />
            <g transform={attr(real)}><Network variant="real" t={t} inset={real.inset} /></g>
          </g>
        )}
        {copyIn > 0.001 && (
          <g opacity={copyIn} transform={`translate(0 ${copyRise.toFixed(2)})`}>
            <g transform={attr(copy)}><Network variant="copy" t={t} /></g>
          </g>
        )}
        <Stream t={t} view={copy} />
        <Mark t={t} />
        {/* A faint warm wash marks the outage. It never flashes. */}
        <rect width={1920} height={1080} fill={AMBER} opacity={0.025 * presence(t, cue.cut, cue.rewind[0], 0.6, 0.4)} pointerEvents="none" />
      </svg>
      <Overlay t={t} clean={clean} />
    </div>
  )
}
