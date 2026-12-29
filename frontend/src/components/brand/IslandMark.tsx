/**
 * An island that keeps its core lit after the link leaves. The shoreline opens
 * where the connection was, and the detached cell is the rest of the network.
 */
export function IslandMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M25 13.6V23L14.5 29 4 23V11L14.5 5l1.6.9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14.5 10.9 19.8 14v6l-5.3 3.1L9.2 20v-6Z" fill="currentColor" />
      <path className="mark-link" d="M25.2 2 28.7 4v4l-3.5 2-3.5-2V4Z" fill="currentColor" />
    </svg>
  )
}
