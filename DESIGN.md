# Design direction: Product Factory app

Chosen by the owner on 2026-11-10 ("Warm editorial").

## Identity
An editor's desk, not a server console. The app turns research into eBooks; the owner reviews
work the agents did and decides. The screen should feel like reading a manuscript with notes in
the margin.

## Palette
| Token | Light | Use |
|---|---|---|
| paper | `#F6F1E8` | page background |
| ink | `#1F2A2E` | text, primary buttons |
| accent | `#C2562F` terracotta | only for "needs your decision" (open gates, approve) |
| ok | `#2F6B4F` | done |
| running | `#2C5D8A` | in progress |

Dark mode keeps the same roles on a deep ink background. Terracotta stays the only accent.

## Typography
- Headings: Fraunces (serif with character; editorial voice)
- Body: IBM Plex Sans
- Data, ids, code: IBM Plex Mono

## Dials
ENERGY 2 / RHYTHM 2 / MOTION 2. Motion is used only to show work in progress (running node,
live connector); it stops under reduced motion.

## Identity motif
The flow drawn as a row of manuscript cards joined by a ruled line; the step that needs the
owner carries the terracotta diamond.
