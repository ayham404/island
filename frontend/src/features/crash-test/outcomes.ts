import type { Track } from '../playback/track'

export const stripHeight = 100
const maximumSlots = 200

export interface Slot { confirmed: number; waitlisted: number }

/** Requests by arrival order. Multiply before dividing, so every request lands in its own slot. */
export function outcomeSlots(track: Track): readonly Slot[] {
  const total = track.requestCount
  const slots = Array.from({ length: Math.min(total, maximumSlots) }, (): Slot => ({ confirmed: 0, waitlisted: 0 }))
  for (const id of track.ids) {
    const { requestIndex, requestConfirmed } = track.branches[id]!
    for (let i = 0; i < requestIndex.length; i++) {
      const slot = slots[Math.floor(requestIndex[i]! * slots.length / total)]!
      if (requestConfirmed[i]) slot.confirmed++
      else slot.waitlisted++
    }
  }
  return slots
}

export function stripPaths(track: Track) {
  const slots = outcomeSlots(track)
  const width = 1000 / slots.length
  const bar = width * 0.68
  let confirmed = ''
  let waitlisted = ''
  slots.forEach((slot, index) => {
    const x = (index * width + (width - bar) / 2).toFixed(2)
    // Half height marks a request that waited. A mixed bin splits by share.
    const filled = slot.confirmed / (slot.confirmed + slot.waitlisted) * stripHeight
    if (filled > 0) confirmed += `M${x} ${stripHeight}v${-filled}h${bar.toFixed(2)}v${filled}Z`
    if (slot.waitlisted > 0) {
      const size = filled > 0 ? Math.max(0, stripHeight - filled - 6) : stripHeight / 2
      const base = filled > 0 ? 0 : stripHeight - size
      waitlisted += `M${x} ${base}h${bar.toFixed(2)}v${size}h${(-bar).toFixed(2)}Z`
    }
  })
  return { confirmed, waitlisted }
}
