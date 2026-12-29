const counts = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
const decimals = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })
const jod = new Intl.NumberFormat('en-JO', {
  style: 'currency', currency: 'JOD', minimumFractionDigits: 3, maximumFractionDigits: 3,
})

export const missing = '—'

export function formatCount(value: number): string {
  return counts.format(value)
}

/** Percentages keep up to two decimals so 64.67% and 66.67% stay distinguishable. */
export function formatPercent(value: number | null): string {
  return value === null ? missing : `${decimals.format(value)}%`
}

function withSign(value: number, text: string): string {
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text
}

export function formatChange(value: number): string {
  return withSign(value, counts.format(Math.abs(value)))
}

export function formatPoints(value: number | null): string {
  if (value === null) return missing
  const text = decimals.format(Math.abs(value))
  return `${withSign(value, text)} ${text === '1' ? 'point' : 'points'}`
}

/** Engine values are integer fils. One dinar is 1,000 fils. */
export function formatJod(minor: number): string {
  return jod.format(minor / 1000)
}

export function formatJodChange(minor: number): string {
  return withSign(minor, jod.format(Math.abs(minor) / 1000))
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`
}

export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}
