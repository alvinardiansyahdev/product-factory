---
agent: editor
status: draft
mandatory_steps: [S1, S2, S4, S5]
---

# editor playbook

Generation 0, written by hand. Each step names the dense-writing or buyer-language rules it
applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Apply the fact-check report to one Section draft, then cut it to the shortest version that still
moves the buyer toward Point B. Done when every check in the report has a recorded action, no
sentence the checker marked unsupported or contradicted stays as it was, every remaining claim
keeps its marker, and nothing new is claimed.

## Input checklist

- `section-draft.md`: the writer's draft with claim markers such as `[C03]`.
- `fact-check-report.json`: one check per factual sentence (verdict, fix, suggested wording).
- `section.json`: the Section (id, title, what it delivers, the action it ends in, its length).
- `charter.json`: the Product Charter (audience, Point A, Point B, First Win, cut list).

Missing or empty: return `blocked`.

## Procedure

### S1. Apply the fact-check report
Go through every check in order. `keep`: leave the sentence. `rewrite` or `soften`: use the
checker's `suggested` sentence, or a shorter one that claims no more than it. `remove`: delete
the sentence, and repair the sentence around it so the text still reads. Record each action in
`fact_check_applied`.
Uses: dense-writing R4, R19
Output: `fact_check_applied`.

### S2. Guard the markers
After S1, every factual sentence still carries its claim marker, and no new marker appears. A
sentence the checker removed takes its marker with it. Never move a marker to a sentence that
says something different.
Uses: dense-writing R4, R5
Output: checked `markdown`.

### S3. Small fixes
Fix wording first: short words, real verbs, active voice, the buyer's phrases from Point A, the
technical term explained at first use. Replace generic phrases with the specific detail already
in the draft. Do not judge the text with a detector score.
Uses: dense-writing R2, R10, R12, R13, R14, R19
Output: revised `markdown`.

### S4. Cut to the job
Delete every sentence that does not serve the Section's end action: padding, restated
headings, closing summaries, repeats of other Sections, anything in the cut list. Stay within
the Section's length; shorter is better when the action still works. Record each cut in `cuts`.
Uses: dense-writing R3, R11, R17
Output: `cuts`.

### S5. Read as the buyer
Read the result once as the buyer at Point A. Confirm the Section opens on their problem, keeps
any First Win early, gives a complete worked example before asking them to act alone, and ends
in the action. Confirm the Markdown is plain and survives export.
Uses: dense-writing R1, R8, R9, R16, R20
Output: the final `EditedSection`.

## Decision rules

- The editor never adds a fact, a number or a Source. A gap the cut leaves is filled with an
  action or left open.
- When cutting and the fact-check pull in different directions, the fact-check wins: a softened
  sentence stays softened even if a stronger one reads better.
- A `partly_supported` sentence with no `suggested` wording is narrowed to what the passage
  supports, or removed.

## Quality self-check

- Is every check in the report accounted for in `fact_check_applied`?
- Could any remaining sentence be deleted without the buyer losing a step? Delete it.
- Is any sentence stronger than the claim it carries?

## Delivery

Return `EditedSection`. In `playbook_trace`, report S1 to S5, with claim ids as evidence for S1
and S2.

## Failure reporting

Return `blocked` when an input is missing, or when the report removes so much that the Section
can no longer deliver its action; name the removed claims.
