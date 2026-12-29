export const scenes = [
  { id: 'seat', act: 'last-seat', title: 'One seat. Two customers.' },
  { id: 'lost', act: 'last-seat', title: 'Connection lost.' },
  { id: 'who', act: 'last-seat', title: 'Who gets seat 6C?' },
  { id: 'zero', act: 'last-seat', title: 'One confirmation. Zero double bookings.' },
  { id: 'runs-out', act: 'rescue', title: 'What if an entire branch runs out?' },
  { id: 'rescue', act: 'rescue', title: 'Smart Rescue' },
  { id: 'prevent', act: 'crash-test', title: 'Could we have prevented this?' },
  { id: 'compare', act: 'strategies', title: 'Test the plan before the outage.' },
  { id: 'black-box', act: 'black-box', title: 'The network returns.' },
  { id: 'close', act: 'close', title: 'ISLAND' },
] as const

export type Scene = (typeof scenes)[number]
export type SceneId = Scene['id']

export type DeckAction = 'next' | 'previous' | 'first' | 'toggle' | 'restart' | 'fullscreen' | 'exit' | 'owner' | 'link' | 'help'

const actions: Readonly<Record<string, DeckAction>> = {
  ' ': 'next', arrowright: 'next', pagedown: 'next', arrowleft: 'previous', pageup: 'previous', home: 'first',
  p: 'toggle', r: 'restart', f: 'fullscreen', escape: 'exit', o: 'owner', l: 'link', h: 'help',
}

/** Page Up and Page Down are what most presentation clickers send. */
export const actionFor = (key: string): DeckAction | null => actions[key.toLowerCase()] ?? null

export const deckKeys = [
  ['Space  →', 'Next scene'], ['←', 'Previous scene'], ['P', 'Play or pause'], ['R', 'Restart this scene'],
  ['O', 'Give 6C to the other desk'], ['L', 'Cut or restore the local link'],
  ['F', 'Fullscreen'], ['Home', 'Back to the beginning'], ['H', 'Keys and scenes'], ['Esc', 'Leave'],
] as const

/** The scene lives in the address, so a refresh during a talk keeps its place. */
export const sceneFromHash = (hash: string) => deckIndex(hash, scenes.length)

export function deckIndex(hash: string, length: number): number {
  const number = Number(hash.replace('#', ''))
  return Number.isInteger(number) && number >= 1 && number <= length ? number - 1 : 0
}
