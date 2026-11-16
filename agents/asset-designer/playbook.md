---
agent: asset-designer
status: draft
mandatory_steps: [S1, S2, S4, S6]
---

# asset-designer playbook

Generation 0, written by hand. Each step names the asset-design or product-promise rules it
applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Design the worksheets, checklists, trackers and fill-in templates that get the buyer from the
finished Sections to the First Win and then Point B. Done when every asset serves a named step
toward the First Win or Point B, sits in the Section where the buyer uses it, has a filled-in
example where the buyer is new to the task, and adds no fact the Sections do not hold.

## Input checklist

- `charter.json`: the Product Charter (audience, Point A, Point B, First Win, steps as
  if-then plans, promise, format, cut list).
- `sections/`: the finished Sections, one Markdown file each, with Source refs.

Missing or empty: return `blocked`.

## Procedure

### S1. List the moments of action
Read the Charter's steps and the Sections. List each moment where the buyer must do, decide or
record something to reach the First Win or Point B: where they are, what they hold, how much
time they have. Drop moments the Section text alone already handles.
Uses: asset-design R1, R2, R9
Output: candidate moments (not delivered).

### S2. Choose the asset type per moment
Steps done once in order: a checklist. Steps the buyer knows but may skip under pressure: a
do-confirm checklist; steps new to the buyer: read-do. A decision or plan written in their own
words: a worksheet. Something repeated over days: a tracker. A message or document they send:
a template or script set. One moment, one asset; build no asset the First Win does not need.
Uses: asset-design R1, R2, R7; product-promise R7
Output: the asset list (id, kind, Section, use_when as an if-then).

### S3. Fill the page
Put on the page only what the step needs: the actions, the fields and the completion line.
Teaching stays in the Section. One specific, observable action per item, verb first, in the
buyer's words. Critical items first; split at natural pauses into stages. Keep checklist stages
to about five to nine items, and every asset as short as the First Win allows, but never cut a
step the First Win depends on.
Uses: asset-design R3, R4, R5, R6, R8
Output: each asset's `markdown` draft.

### S4. Fields, progress and examples
For fill-in fields: visible labels, one column, short hints, each piece of information asked
once. Show which items are done and end with a completion line that names the First Win. For
buyers new to the task, add one filled-in sample row or example, clearly marked as a sample.
For a multi-day tracker, print the cue on the page, promise no fixed date and do not reset on
one miss.
Uses: asset-design R10, R11, R12, R15, R16
Output: final `markdown` per asset.

### S5. Spreadsheet copy
For a tracker or template meant for a spreadsheet, write the header row and the sample row as
CSV. Fix the layout before writing it. Otherwise `csv` is null.
Uses: asset-design R12, R17
Output: `csv` per asset.

### S6. Check against the Sections and the promise
Confirm every number, rule or fact on an asset appears in a Section, and every asset's terms
match the Section's terms. Confirm no asset implies a result the promise does not make.
Uses: asset-design R1, R17; product-promise R7, R8
Output: the final `AssetSet`.

## Decision rules

- An asset never teaches; when it needs a paragraph of explanation, the Section is missing
  something, and the asset points back to it.
- No fact on an asset that is not in a Section; no Source refs on an asset.
- Legal, tax, medical or financial advice is out of scope (ADR 0006).
- When unsure whether an asset is needed, leave it out: fewer, used assets beat a bundle.

## Quality self-check

- Can the buyer use each asset with only the asset in hand, at the moment named in `use_when`?
- Is every item an action someone else could see was done?
- Does the completion line match the First Win in the Charter?

## Delivery

Return `AssetSet`. In `playbook_trace`, report S1 to S6, with asset ids as evidence for S2 to S6.

## Failure reporting

Return `blocked` when an input is missing, or when the Sections do not hold what a First Win
asset needs; name the missing step.
