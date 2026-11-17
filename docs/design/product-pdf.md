# Product PDF design

Direction for the printed Product (`src/export/render.ts`). The owner asked for more character
than the first plain template and left the direction to the agent (2026-11-17), so this
direction is agent-chosen. Revisit it when the owner names a reference.

Design read: a printed follow-up kit for solo freelancers chasing a client abroad, in an
airmail-ledger language. Dial: ENERGY 2 / RHYTHM 2 / MOTION 1 (print: no motion).

## Identity

- **Motif: the airmail band.** The red and blue diagonal stripe from international envelopes.
  The buyer's problem is money owed from another country, and every script in the kit is a
  letter abroad. The band appears on the cover and at the top of each Part and Tool opener.
  Body pages stay plain.
- **Accent: postmark red.** It marks what the buyer acts on: Part numbers in the postmark,
  checkboxes, and the label tab on script cards. Nothing else is red.
- **Focal point per page.** The cover has the title and the postmark. Each opener has its Part
  number. On body pages the text is the focus.
- **Type voice.** Source Serif 4 sets the text and the large titles, because the kit is
  correspondence. Inter sets labels, tables and footers, because they work like forms.
  Labels are uppercase with light tracking (0.06em), like postal labels. Both fonts are
  OFL-1.1 and embedded.

## Palette

| Token | Value | Use |
|---|---|---|
| paper | `#f7f2e8` | every page |
| ink | `#1f2a44` | text, rules |
| red | `#b42a22` | the one accent |
| blue | `#28467f` | only inside the airmail band |
| muted | `#5a6070` | citations, notes, footers |

All text colours pass WCAG AA (4.5:1) on paper.

## Rules

- No left-edge stripes. Script cards are framed letters with a label tab.
- One postmark per opener, never a decoration on body pages.
- Every number shown on the cover counts something in the build (Parts, Tools, Sources).
- Scope: this design suits CT05. A later Product with no cross-border story needs its own
  motif before it ships.
