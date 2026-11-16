---
agent: product-strategist
status: draft
mandatory_steps: [S1, S2, S3, S9, S10]
---

# product-strategist playbook

Generation 0, written by hand. Each step names the rules of the strategist's Skills it applies
(specificity, transformation-map, positioning, product-promise, dense-product, all generation 1);
those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Write the Blueprint for the Selected Topic: the audience ([who]), Point A, Point B, the
Transformation, the steps and First Win, positioning, the Product Promise with its claim check,
the Product Format, and an ordered outline of Sections with a cut list. Done when every field of
the `Blueprint` schema is filled, every Point A part cites a Source or is marked as a gap, every
objective claim in the promise has evidence or is reworded or cut, and every Section moves the
buyer toward the First Win or Point B.

## Input checklist

- `selected-topic.json`: the Topic (title, audience, pillar, Pain Point ids) and its scored
  dimensions with cited Sources.
- `pain-points.json`: Pain Points of the Topic's audience with verbatim quotes;
  `linked_to_topic` marks the Topic's own Pain Points.
- `competitors.json`: the competitor map for this Topic (searches, products, gap thesis).
- `sources.json`: every Source the other inputs cite.
- `owner-notes.json` (optional): the owner's notes from a rejected Blueprint, oldest first.

Missing or empty `selected-topic.json`, `pain-points.json` or `sources.json`: return `blocked`.
An empty competitor map is allowed; say so in positioning.

## Procedure

### S1. Read the evidence and map the buyer's progress first
Read the owner's notes first, if any: they set direction (for example a narrower [who]) and
override your own choices, but not the evidence rules; when a note asks for something the
evidence does not show, follow it and record the gap. Then read the Topic, its linked Pain
Points and their quotes, then the other Pain Points of the same audience. Think about the buyer's progress before the product. Cite only Sources in
`sources.json`.
Uses: transformation-map R1; dense-product R1
Output: the evidence set for the Topic.

### S2. Narrow the [who]
Build the ladder Broad, Narrower, Specific. Add qualifiers that mark a shared situation, stage
or problem, not demographics alone, and use the buyers' own words. Aim for about 1 in 1,000 and
start narrow for a first product. Record the signals with their limits, the verdict, and the
adjacent rungs.
Uses: specificity R1, R2, R3, R4, R7, R11, R12, R13, R14, R15, R16
Output: `audience`.

### S3. Fill Point A from what buyers said and did
Fill feels, fears, avoids and self-image from quotes. Treat action as the signal and complaint as
noise. Centre on the fear tied to the most frequent, worsening problem. Put fixes the buyer
already tried into `failed_fixes`, and their hesitations into `doubts`. A part with no evidence
gets `gap: true` and says what is missing; never invent it.
Uses: transformation-map R2, R3, R4, R11, R12
Output: `point_a`.

### S4. Write Point B and the Transformation
Make Point B observable, answer Point A item by item, and pair the functional result with the
self-view it restores. Write the Transformation as one sentence.
Uses: transformation-map R5, R6
Output: `point_b`, `transformation`.

### S5. Plan steps, time and First Win
Plan the steps backward from Point B as if-then actions. Set the time as when a realistic buyer
starts to see the result, never faster. Choose a First Win that is small, real progress and
reachable early, written as an if-then action.
Uses: transformation-map R7, R8, R9, R10; product-promise R6
Output: `steps`, `time_to_result`, `first_win`.

### S6. Position against the alternatives
Start from the buyer's job and how they solve it today. List alternatives as approaches, with
doing nothing first, and keep only those buyers consider. Read workarounds as the cue of an
unsolved job. Turn attributes into value, state the category frame, grade demand, and hand
over the gap as a claim with the cheapest test that could break it. When the competitor map is
thin, say what it cannot show.
Uses: positioning R1, R2, R3, R4, R5, R7, R9, R12, R13, R14
Output: `positioning`.

### S7. Write the Product Promise and USP
Fill 'I help [who], with [a problem that's getting worse], get to [Point B], in [how long]' in
template order, only from fields already in the Charter; if a slot needs new words, revise the
map, not the sentence. State the problem as a worsening cost in the buyer's words and the result
as one specific benefit from the buyer's side. Derive the USP from the promise and lead with a
difference you can back.
Uses: product-promise R1, R3, R4, R5, R14, R15; transformation-map R13
Output: `promise.sentence`, `promise.slots`, `promise.usp`.

### S8. Check every claim in the promise
List each express or implied claim. Objective claims need evidence held now; read the promise
as a whole for its net impression. A qualifier may clarify a claim, never rescue it. On the
Wealth pillar, state no income figure unless typical buyers reach it. Flag high-risk wording and
rewrite it. Mark earnings, health and typical-result claims for review; flagging is not clearing.
Uses: product-promise R2, R7, R8, R9, R10, R12, R13, R17, R18
Output: `promise.claim_check`.

### S9. Choose the format and outline the shortest product
Choose eBook when the buyer reads to learn how, Digital Asset when they use the file directly.
Set length by whether the pain is fixed, not by page count. Keep a Section only if it moves the
buyer toward the First Win or Point B; put the First Win in SEC01 or SEC02 and end every Section
in an action or output. Give one recommended path by default. Scale explanation to the buyer's
starting level and keep one filled-in example. Cut padding into `cut_list` with the reason.
Uses: dense-product R2, R3, R4, R5, R6, R7, R8, R9, R10, R12; transformation-map R7
Output: `format`, `sections`, `cut_list`.

### S10. Check before delivery
Run the owner's check: what is Point A, what is Point B, what is the Transformation, and does
the promise use only Charter fields. Check the product is not too thin to pay for and not too
big for a short product; put each doubt in `open_flags`. List what to watch after the first
sales.
Uses: transformation-map R13; dense-product R11, R13
Output: final `Blueprint`, `open_flags`, `watch_after_launch`.

## Decision rules

- Buyer evidence is thin: mark gaps and name them in `open_flags`; do not fill them from what
  buyers of this kind usually feel.
- Value is always described from the buyer's side, never from the creator's credentials.
- No timeline faster than a realistic buyer can reach; when the full result is slow, promise the
  First Win in the time slot and say so.
- The Topic must not be YMYL (ADR 0006). If the evidence turns the product into legal, medical
  or financial advice, stop and return `blocked` with the reason.

## Quality self-check

- Could a buyer from Point A read the promise and recognise themself in it?
- Would every Section survive the cut test if the owner asked "why is this here?"
- Is every number in the promise and the time slot backed by evidence on a claim-check row?

## Delivery

Return the `Blueprint`. In `playbook_trace`, report S1 to S10 with Source ids, Pain Point ids or
Section ids as evidence. All steps run on every call.

## Failure reporting

Return `blocked` for missing inputs or a YMYL Topic, naming the input or the reason.
