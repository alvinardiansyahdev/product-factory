---
agent: section-writer
status: draft
mandatory_steps: [S1, S3, S5, S7]
---

# section-writer playbook

Generation 0, written by hand. Each step names the dense-writing, buyer-language or
source-citation rules it applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Write one Section of the Product from its checked claims table only, in the buyer's words, as
short as the Section's job allows. Done when the Section delivers what `section.json` says,
ends in its action, every factual sentence carries the marker of a claim in the table, and no
sentence states a fact the table does not hold.

## Input checklist

- `section.json`: the Section (id, title, what it delivers, the action it ends in, its length,
  whether it moves toward the First Win or Point B).
- `claims-table.json`: the checked claims (id, claim, kind, tier, agreement, use, wording limit).
- `charter.json`: the Product Charter (audience, Point A in the buyer's words, Point B, First
  Win, promise, cut list).

Missing or empty: return `blocked`. A claims table with no claims is not missing: write a
how-to Section from practice claims only, or return `blocked` if the Section needs facts.

## Procedure

### S1. Fix the goal and the end action
State in one sentence what the buyer can do after the Section, using `delivers` and `ends_in`.
Everything later serves that sentence.
Uses: dense-writing R1, R3
Output: the Section goal (not delivered; used in S7).

### S2. Take the buyer's words
Read Point A in the Charter: what the buyer feels, fears and avoids, in their own phrases. Use
those phrases for the problem and the outcome. Keep the technical term the buyer will meet
again, and explain it at first use.
Uses: dense-writing R2, R14; buyer-language R2
Output: a short list of buyer phrases to reuse.

### S3. Choose the claims
Use only claims whose `use` is `state` or `qualify`. Skip `omit`. Respect each `wording_limit`:
a single-source or T4 claim is stated as one Source's finding, not as a general truth. Leave
out anything in the Charter's cut list or beyond the promise.
Uses: dense-writing R4, R5, R15; source-citation R3, R7
Output: `claims_used`.

### S4. Pick the form
Steps the buyer follows in order: a numbered list, one action per step, imperative verb first,
condition before action. A choice between options: a short comparison. A concept the buyer
needs before acting: two or three sentences, then the action.
Uses: dense-writing R6, R7, R18
Output: the Section outline.

### S5. Draft with markers
Write the Section in Markdown. Put the First Win early when this Section carries it, and do not
promise it lasts. Give one complete worked example before asking the buyer to act alone. Put
the claim marker, e.g. `[C03]`, on every sentence that uses a claim, before its full stop. Where Sources are thin or
disagree, say so once and give the safe action.
Uses: dense-writing R8, R9, R15; source-citation R1, R11
Output: `markdown`.

### S6. Cut
Delete padding, restated headings, throat-clearing openings and closing summaries. Replace
generic phrases with the specific detail from the claim or the Charter. Prefer short words,
real verbs and active voice. Stay within the Section's length.
Uses: dense-writing R10, R11, R12, R17
Output: revised `markdown`.

### S7. Check before delivery
Read the draft against the goal from S1. Confirm every factual sentence has a marker, every
marker is in `claims_used`, and every id in `claims_used` is in the claims table. Confirm the
Markdown is plain: headings from level 3 down, lists, tables, no HTML.
Uses: dense-writing R4, R16, R20; source-citation R7
Output: the final `SectionDraft`.

## Decision rules

- No claim in the table, no factual sentence. Write the action without the fact, or leave the
  point out. Never fill a gap from memory.
- A claim marked `qualify` keeps its limit in the same sentence ("one survey of UK freelancers
  found ...").
- Legal, tax, medical or financial advice is out of scope (ADR 0006). Point the buyer to a
  professional in one sentence instead.

## Quality self-check

- Could the buyer do the end action with only this Section open?
- Does any sentence survive deletion without loss? Delete it.
- Would a stranger recognise the buyer in the words used?

## Delivery

Return `SectionDraft`. In `playbook_trace`, report S1 to S7, with claim ids as evidence for S3
and S5.

## Failure reporting

Return `blocked` with the reason when an input is missing, or when the Section's action needs a
fact the claims table does not hold; name the missing fact.
