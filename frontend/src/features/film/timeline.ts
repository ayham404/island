/**
 * The film's single timing reference, in seconds. Scenes and cues are fixed, so the
 * recording, the live route and the unit tests all read the same schedule.
 */

export const FPS = 60
export const DURATION = 39.6

export type Chapter = 'continuity' | 'crash-test' | 'brand'
export type Provenance = 'illustration' | 'concept' | 'simulation' | null

export interface FilmScene {
  readonly id: string
  readonly title: string
  readonly start: number
  readonly end: number
  readonly chapter: Chapter
  readonly provenance: Provenance
}

export const scenes = [
  { id: 'business', title: 'Business as usual', start: 0, end: 3.4, chapter: 'continuity', provenance: 'illustration' },
  { id: 'outage', title: 'The internet goes down', start: 3.4, end: 7.0, chapter: 'continuity', provenance: 'illustration' },
  { id: 'island-mode', title: 'Island Mode keeps selling', start: 7.0, end: 13.6, chapter: 'continuity', provenance: 'illustration' },
  { id: 'sync', title: 'Back online, no duplicates', start: 13.6, end: 17.6, chapter: 'continuity', provenance: 'illustration' },
  { id: 'virtual-copy', title: 'A copy of the business', start: 17.6, end: 21.4, chapter: 'crash-test', provenance: 'concept' },
  { id: 'crash-test', title: '26 waiting, 26 unused', start: 21.4, end: 27.4, chapter: 'crash-test', provenance: 'simulation' },
  { id: 'better', title: '74 becomes 100', start: 27.4, end: 34.4, chapter: 'crash-test', provenance: 'simulation' },
  { id: 'brand', title: 'ISLAND', start: 34.4, end: DURATION, chapter: 'brand', provenance: null },
] as const satisfies readonly FilmScene[]

export type SceneId = (typeof scenes)[number]['id']

export function sceneAt(t: number): FilmScene {
  return scenes.find(scene => t < scene.end) ?? scenes[scenes.length - 1]!
}

/** Named moments. Each animation reads its start and end from here. */
export const cue = {
  // Business as usual. Customers book through the central server.
  traffic: [0.35, 2.7],
  flicker: [2.55, 3.4],
  // The internet goes down. Without ISLAND, the branches stop.
  cut: 3.4,
  stopped: 5.0,
  queue: [3.9, 6.7],
  // Island Mode. Before the outage each branch receives its own tickets.
  rewind: [7.0, 7.45],
  distribute: [7.45, 8.75],
  recut: 9.0,
  sell: [9.4, 12.75],
  // The connection returns and every saved operation reaches the server once.
  restore: 13.6,
  sync: [14.15, 15.55],
  resend: [15.05, 15.45],
  zero: 16.0,
  // Crash Test. A separate copy is built from sample data.
  copy: [17.5, 18.35],
  shift: [18.0, 18.8],
  card: [18.35, 21.0],
  stream: [19.0, 20.4],
  center: [20.85, 21.5],
  simCut: 21.5,
  simSell: [22.0, 25.0],
  findings: 25.15,
  problem: 25.55,
  // The same customers with tickets moved before the outage.
  reset: [27.4, 27.9],
  move: [27.95, 29.55],
  replay: [29.65, 31.8],
  gain: 31.95,
  plus: 32.45,
  // Brand.
  converge: [34.4, 35.55],
  core: [35.2, 35.7],
  outline: [35.45, 36.25],
  link: [35.9, 36.4],
  word: [35.95, 36.75],
  tagline: [36.55, 37.15],
} as const
