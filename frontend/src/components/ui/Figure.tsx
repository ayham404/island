import type { ReactNode } from 'react'

interface FigureProps {
  readonly label: string
  readonly value: ReactNode
  readonly note?: string | undefined
  readonly tone?: 'critical' | 'offline' | undefined
}

/** One labeled number. Groups of figures share a `dl`. */
export function Figure({ label, value, note, tone }: FigureProps) {
  const color = tone === 'critical' ? 'text-critical' : tone === 'offline' ? 'text-offline' : ''
  return (
    <div className="flex flex-col-reverse justify-end gap-1.5">
      <dt className="text-sm whitespace-nowrap text-soft in-data-presenting:text-lg">{label}</dt>
      <dd className={`figure-value text-2xl in-data-presenting:text-[2.75rem] ${color}`}>
        {value}
        {note && <span className="ml-2 hidden text-sm font-normal tracking-normal text-soft sm:inline in-data-presenting:text-base">{note}</span>}
      </dd>
    </div>
  )
}
