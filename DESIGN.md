# Design direction: Product Factory app

Owner's reference (2026-11-10): the Synthesise AI app (https://synthesise.ai/), dashboard
screenshots on its landing page. Replaces the earlier "Warm editorial" direction, which the owner
rejected ("warnanya jelek").

## Identity
A dark creator studio: near-black canvas, white type, quiet hairline borders, one purple to coral
gradient that marks what needs the owner. Sidebar navigation on the left. Our own name and no
logo; the reference's brand and logo are not copied.

## Palette (dark is the default, light is a toggle)
| Token | Dark | Light | Use |
|---|---|---|---|
| bg | `#010205` | `#ffffff` | page |
| panel | `#0e0f12` | `#f6f6f8` | cards, sidebar |
| text | `#ffffff` | `#0b0b0f` | text, primary (solid) buttons |
| muted | `#a9aab0` | `#55565d` | secondary text |
| line | white 8% / 20% | black 8% / 18% | hairline borders |
| gradient | `#B25AF9` → `#FF7155` | same | only "needs your decision": open gate, approve, decision count |
| ok / running / failed | green / blue / red | darker tones | step status |

## Typography
- Headings: Schibsted Grotesk (as in the reference)
- Body: Lato (as in the reference)
- Data, ids, code: IBM Plex Mono

## Dials
ENERGY 2 / RHYTHM 2 / MOTION 2. Motion only shows work in progress (running step, live
connector); it stops under reduced motion.

## Owner overrides of antislop defaults (recorded per R-37)
- R-01 purple to coral gradient: kept, because it is the reference's identity. Purpose: it marks
  the one thing that needs the owner. Never used as a page background.
- R-21 dark default: kept, matching the reference. A working light theme toggle ships too.
- R-13 glow: one soft gradient glow, behind the decision card only.
