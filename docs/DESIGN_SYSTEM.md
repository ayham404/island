# Design system

Phase 03 set the visual direction below. Phase 07 raised contrast and type size for projectors and added the guided presentation. The product should give operators a clear next action before, during and after an outage.

## Concept

Each branch is an island. One hexagonal cell is one booking right, so the size of an island is its allocation. Confirmed bookings light cells from the center outward. Waitlisted requests collect offshore as hollow cells. A cable joins each island to the central server and is visibly cut during an outage.

The mark is an open hexagon around a solid cell, with one cell apart from it. `components/brand/IslandMark.tsx` draws it in the current text color, which also gives the monochrome version. `public/` holds the favicon and the installed-app icons.

## Tokens

`src/styles/tokens.css` defines the tokens for Tailwind and plain CSS.

| Role | Token | Value |
| --- | --- | --- |
| Page, panel, raised surface | `water`, `surface`, `raised` | `#071116`, `#0d1d24`, `#142a33` |
| Lines | `line`, `line-strong` | `#1e353f`, `#3b5661` |
| Text | `ink`, `soft`, `faint` | `#f4f7f5`, `#a6bbc0`, `#7d959c` |
| Confirmed booking or primary action | `accent` | `#50e3c2` |
| Connected | `connected` | `#50e3c2` |
| Isolated, low or idle rights | `offline` | `#ffb054` |
| Exhausted, waitlisted or worse result | `critical` | `#ff637d` |
| Unused right | `land`, `land-edge` | `#15424b`, `#337a80` |

Archivo Condensed sets headlines and large numbers through the `display` class. Geist is the interface face and Geist Mono is used for identifiers. All three are bundled with their license. From 1200px wide the root font size follows the viewport, so sizes in `rem` grow on a projector. Counts use tabular numerals. Controls have a 6px radius and panels 10px. Short feedback lasts 140ms and state changes 420ms.

## Shared presentation rules

- Lead each page with a sentence that states the finding. Put the numbers beside it. Use lines and space to group content before adding a panel.
- Keep the booking action and remaining rights visible on narrow screens.
- Pair color with text and a shape. `StatusGlyph` provides connected, Island Mode, running low, no rights left, synchronizing, no contact and no data.
- Never show local activity in a central-server view of an isolated branch. Show the last known count, its time and a dash for unknown values.
- Label simulations and previews with the `provenance` class, a dashed circle before the text. Show an empty state when there is no real data. Report a worse recommendation as plainly as a better one.
- Show “No demand” when fulfillment is null. Use a dash for other unavailable values.
- Use React Flow for links between server and terminals. Provide a table with the same information. Use Recharts for plan comparison with labeled values and a table. Keep scales constant across plans.
- Draw confirmed requests at full height and waitlisted requests at half height, so the difference does not depend on color.
- Use motion for transitions and recorded events. Honor reduced motion and provide pause, seek and skip controls. Announce status changes through live regions. Keep focus visible and preserve keyboard access.
- Show a clear confirmation or waitlist result after a booking. Give failed writes an actionable error. Use a null estimate for unknown operating time. Label value estimates and show assumptions.
- Keep fonts, icons and assets local to the build. Use Lucide React for action icons. Verify the production shell with the network disabled.

## Layout

Support 1920 × 1080, 1366 × 768, tablets and phones from 390px wide. The sidebar shows icons only below 1536px and becomes a bottom bar below 768px. Presentation mode sets `data-presenting` on the shell. Style it with the `in-data-presenting:` variant.

## Guided presentation

`/present` shows one idea per scene. The root font size is 1% of a 16:9 frame. Each scene has one headline, one supporting line and one picture. Only the presenter moves to the next scene. Motion inside a scene selects among results that are already computed, so pausing or replaying cannot change an outcome. The [presentation story](PRESENTATION_STORY.md) documents the 13 scenes. The short cut uses `?short` and the original tour uses `?classic`.

A dashed hatched frame marks an alternative that did not happen. A recorded result has a solid frame.
