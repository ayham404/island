import type { BranchStatus } from '../../features/playback/track'

export const statusLabels: Readonly<Record<BranchStatus, string>> = {
  connected: 'Connected',
  isolated: 'Island Mode',
  warning: 'Running low',
  exhausted: 'No rights left',
  reconnecting: 'Reconnecting',
  synchronizing: 'Synchronizing',
  recovered: 'Recovered',
  unknown: 'Not enrolled',
  stale: 'No contact',
}

/** Each status has its own silhouette, so it stays readable without color. */
export function StatusGlyph({ status, className = '' }: { status: BranchStatus; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`status-glyph ${className}`} data-status={status} aria-hidden="true">
      {status === 'connected' && <circle cx="8" cy="8" r="4.5" fill="currentColor" />}
      {status === 'isolated' && (
        <>
          <circle cx="8" cy="8" r="2.5" fill="currentColor" />
          <path d="M8 2a6 6 0 1 0 6 6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </>
      )}
      {status === 'warning' && (
        <path d="M8 2.5 14 13H2Z" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      )}
      {status === 'exhausted' && (
        <path d="M8 1.5 13.6 4.75v6.5L8 14.5l-5.6-3.25v-6.5ZM5 8h6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      )}
      {status === 'reconnecting' && (
        <circle className="spin" cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeDasharray="4 3.6" />
      )}
      {status === 'synchronizing' && (
        <path d="M5 13V4M2.5 6.5 5 4l2.5 2.5M11 3v9M8.5 9.5 11 12l2.5-2.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {status === 'recovered' && (
        <path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {status === 'stale' && (
        <path d="M12.2 5.2A5.5 5.5 0 0 1 5.2 12.2M3.8 10.8A5.5 5.5 0 0 1 10.8 3.8M2.5 13.5l11-11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      )}
      {status === 'unknown' && (
        <circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="1.5 2.4" strokeLinecap="round" />
      )}
    </svg>
  )
}
