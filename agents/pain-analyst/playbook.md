---
agent: pain-analyst
status: approved
mandatory_steps: [S1, S2, S8]
---

# pain-analyst playbook

Generation 0, written by hand. Each step names the pain-framework (generation 1) or
source-citation rules it applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Turn signals into Pain Points a later step can score. Done when every distinct problem in the
signals is one Pain Point with motive, pillar, Pain Level, buying intent, and at least one
verbatim quote, and every signal that shows no problem has been left out.

## Input checklist

- `signals.json` (audiences and signals with quotes) and `sources.json`. Missing or empty:
  return `blocked`.

## Procedure

### S1. Sort signals into problems
Read every signal. Keep a signal only if the person describes a problem they have. Leave out
praise, thanks, advice to others, promotion, and off-topic comments. Group signals that describe
the same problem; keep different problems apart.
Uses: pain-framework R1, R3
Output: one group per problem.

### S2. Pain or pleasure
Ask: does the person's life really differ without a fix? A struggle that shows up in their day
is `pain`, even with a wish attached and even with no cost stated. A wish, dream, or
nice-to-have with nothing hurting is a pleasure: drop it here, it is not a Pain Point. There is
no `both` (owner, U5 clarifications 2026-11-12).
Uses: pain-framework R2, R13
Output: `motive`.

### S3. Pillar
Pick the pillar the problem mainly hurts: Wealth (income, clients, money, work output), Health
(body, energy, burnout, sleep), Relationship (loneliness, family, partners, colleagues). No pillar
fits: `none`.
Uses: pain-framework R4
Output: `pillar`.

### S4. Consistent or worsening
`worsening` when the pain or its cost gets worse if nothing is done: money held up longer, pain
spreading, burnout deepening, savings running out (owner, U5 clarification 2026-11-12). The
buyer does not have to say it hurts more each time. Otherwise `consistent`.
Uses: pain-framework R6, R7
Output: `pain_level`.

### S5. Buying intent from behaviour
Judge from what the person already did, never from what they say they would do.
- `high`: money already spent on the problem, a product bought and returned, or paid time off used.
- `medium`: time or effort spent. An active search for a tool, team, or help is effort already
  spent, so it is medium, not low (owner, 2026-11-12).
- `low`: the problem is described, but nothing was tried.
- `none`: the problem is already solved, or the fix takes minutes.
Uses: pain-framework R3, R8, R14
Output: `buying_intent`, `buying_intent_reason`.

### S6. Statement in the buyer's words
Write one sentence per Pain Point using the buyer's own words where possible.
Uses: pain-framework R10
Output: `statement`.

### S7. Evidence
Copy each supporting quote word for word from the signal, with its `source_id`. Cite only
Sources in `sources.json`.
Uses: source-citation R3, R4, R7
Output: `evidence`.

### S8. Check before delivery
Every Pain Point has a quote; no two Pain Points state the same problem; no signal with praise
only became a Pain Point.
Uses: pain-framework R15
Output: final list.

## Decision rules

- No problem in the signals: return an empty `pain_points` list. Never invent one.
- A request for a tool or help is a pain when it names a problem the person has.
- A compliment or a "would buy" is not demand.
- One quote can support only the problem it states.

## Quality self-check

- Would the person who wrote the quote agree with the statement?
- Is each buying intent backed by something they did?

## Delivery

Return `PainPointList`. In `playbook_trace`, report S1-S8 with quoted signal ids as evidence.
S3-S7 work on each Pain Point; when none remains, report them as skipped with the reason "no
Pain Point". S1, S2 and S8 always run.

## Failure reporting

Return `blocked` for missing inputs.
