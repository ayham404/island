import type { Track } from '../../features/playback/track'

/** Vertical marks in a 1000 by 100 space. Stroke width stays constant when it stretches. */
export interface TapePaths {
  readonly confirmed: string
  readonly waitlisted: string
  readonly demand: string
}

const width = 1000
const maximumMarks = 240

export interface Mark {
  readonly position: number
  readonly confirmed: number
  readonly waitlisted: number
}

/** Requests keep their place in the shared stream. Dense streams are counted into bins. */
export function tapeMarks(track: Track, id: string): readonly Mark[] {
  const { requestIndex, requestConfirmed } = track.branches[id]!
  const total = track.requestCount
  if (requestIndex.length <= maximumMarks) {
    return Array.from(requestIndex, (index, i) => ({
      position: (index + 0.5) / total,
      confirmed: requestConfirmed[i]!, waitlisted: 1 - requestConfirmed[i]!,
    }))
  }
  const bins = Array.from({ length: maximumMarks }, () => ({ confirmed: 0, waitlisted: 0 }))
  for (let i = 0; i < requestIndex.length; i++) {
    const bin = bins[Math.min(maximumMarks - 1, Math.floor(requestIndex[i]! * maximumMarks / total))]!
    if (requestConfirmed[i]) bin.confirmed++
    else bin.waitlisted++
  }
  return bins.map((bin, i) => ({ ...bin, position: (i + 0.5) / maximumMarks }))
}

export function tapePaths(track: Track, id: string): TapePaths {
  const marks = tapeMarks(track, id)
  const tallest = Math.max(1, ...marks.map(mark => mark.confirmed + mark.waitlisted))
  let confirmed = ''
  let waitlisted = ''
  let demand = ''
  for (const mark of marks) {
    const count = mark.confirmed + mark.waitlisted
    if (count === 0) continue
    const x = (mark.position * width).toFixed(1)
    const height = Math.max(18, count / tallest * 100)
    const line = `M${x} 100V${(100 - height).toFixed(1)}`
    demand += line
    if (mark.confirmed >= mark.waitlisted) confirmed += line
    // Waitlisted marks are half height, so the outcome also reads without color.
    else waitlisted += `M${x} 100V${(100 - height / 2).toFixed(1)}`
  }
  return { confirmed, waitlisted, demand }
}
