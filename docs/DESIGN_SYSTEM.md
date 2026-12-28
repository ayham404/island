# Design system

Claude Code owns the Phase 03 visual direction. The Phase 01 screen presents the ISLAND wordmark, “Business Never Stops.” and a live connection label. The product should give operators a clear next action before, during and after an outage.

## Shared presentation rules

- Use a readable sans-serif face, tabular numerals for counts and a consistent spacing scale. Keep the booking action and remaining rights visible on narrow screens. Use Tailwind tokens for surfaces, text, borders and focus states.
- Pair color with text and icons. Distinguish checking, connected, unavailable, stale and unknown. Display the last observation time next to stale data. Label counts as local or server-confirmed. Explain when sync is pending.
- Use React Flow for links between server and terminals. Provide a keyboard-accessible terminal list with the same information. Use Recharts for plan comparison with labeled values and a table. Keep scales constant across plans.
- Use Motion to show transitions and replay recorded events. Honor reduced motion and provide pause, seek and step controls. Announce status changes through accessible live regions. Keep focus visible and preserve keyboard access.
- Show a clear confirmation or waitlist result after commit. Give failed writes an actionable error. Use a null estimate for unknown operating time. Label value estimates as synthetic and show assumptions.
- Keep fonts, icons and assets local to the build. Use Lucide React for action icons. Verify the production shell with the network disabled.
