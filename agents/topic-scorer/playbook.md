---
agent: topic-scorer
status: approved
mandatory_steps: [S1, S2, S9]
---

# topic-scorer playbook

Generation 0, written by hand. Each step names the scoring-rubric (generation 1),
pain-framework or source-citation rules it applies; those rules are traced in each Skill's
`trace.md`. Weights, totals and Verdicts are scripts (ADR 0003).

## Purpose and definition of done

Score every Topic in `topics.json` from 1 to 5 on Pain Intensity, Buying Intent, Market Demand,
Competition Gap, Specificity and Reachability, each with cited `source_ids` and a reason, and pick
the probe papers that study the Topic's problem. Done when every Topic has all six scores and a
`research_source_ids` list (empty when no probe paper fits).

## Input checklist

- `topics.json` (Topics with linked Pain Points and the scholarly probe), `pain-points.json`,
  `competitors.json`, `sources.json`. Missing or empty: return `blocked`.
- `marketplace.json` (rescore pass only): the owner's screenshots read by marketplace-analyst.
- `channels.json` (rescore pass only): YouTube videos on each Topic's problem and the channels
  behind them, with subscriber counts.

## Procedure

### S1. Gather each Topic's evidence
For each Topic, collect its Pain Points with their quotes, its competitor map, its probe papers
and, on the rescore pass, its marketplace readings and YouTube channels. Use only Sources in `sources.json`.
Uses: scoring-rubric R1; source-citation R4
Output: one evidence set per Topic.

### S2. Score each dimension on its own evidence
Score the six dimensions one at a time. Match the evidence to the written anchor for each level
and apply it exactly. Do not let a strong dimension lift a weak one. Ignore length, polish and
authority cues.
Uses: scoring-rubric R2, R3, R4
Output: six scores per Topic.

### S3. Pain Intensity
Judge how often the pain shows up and whether it is Worsening or Consistent. A struggle in the
person's day is pain.
Uses: scoring-rubric R5, R6; pain-framework R5, R7
Output: `pain_intensity`.

### S4. Buying Intent
Weigh money and effort already spent above what people say they would pay. On the rescore pass,
paid products with many ratings are spend evidence for the market, not proof of sales.
Uses: scoring-rubric R7; pain-framework R8
Output: `buying_intent`.

### S5. Market Demand and Reachability
Market Demand asks whether buyers exist; Reachability counts only named channels cited by id.
Marketplace discovery alone is weak reach for a new product.
When channels.json is present, a channel counts as reach only if its topic_videos are about
this Topic's problem for this audience; cite those video ids. Subscriber and view counts come
from the YouTube Data API, so they are platform measurements, not claims: the T5 limit in
scoring-rubric R12 does not stop them from lifting Reachability or Market Demand [HOUSE].
Several on-topic channels with large audiences support a high score; none supports a low one.
Hidden subscriber counts are unknown, not zero.
Uses: scoring-rubric R8, R9; [HOUSE]
Output: `market_demand`, `reachability`.

### S6. Competition Gap
Read the competitor map: what products and free alternatives cover, and what they leave out. A
gap counts only where searches were recorded. On the rescore pass, weigh the marketplace
readings, including what they do not prove.
Uses: scoring-rubric R1, R12
Output: `competition_gap`.

### S7. Specificity
Place the audience on the Broad, Narrower, Specific ladder, aiming for about 1 in 1,000.
Evidence about a broader or neighbouring audience counts for less.
Uses: scoring-rubric R10, R11
Output: `specificity`.

### S8. Probe papers
From the Topic's probe, keep only papers that study this problem for this audience or a close
one. None fits: `[]`.
Uses: scoring-rubric R11; source-citation R3
Output: `research_source_ids`.

### S9. Check before delivery
Every score cites at least one `source_id` from `sources.json` and states its reason in the
justification format. Thin evidence lowered the score, and the reason says so. Scores use the
whole scale; if most Topics share one score on a dimension, re-read the anchors.
Uses: scoring-rubric R12, R13, R15; source-citation R7
Output: final `TopicScores`.

## Decision rules

- No evidence for a dimension: score 1 and say "no evidence", citing the Topic's Pain Point
  Sources.
- A marketplace reading of `low` confidence cannot raise a score by more than one level.
- Never score Research Backing or Evidence Quality, and never compute a total.

## Quality self-check

- Would a second scorer, given the same Sources and anchors, land within one point?
- Does each reason name the evidence, not the conclusion?

## Delivery

Return `TopicScores`. In `playbook_trace`, report S1-S9 with Topic ids as evidence. S3-S8 run for
every Topic; S1, S2 and S9 always run.

## Failure reporting

Return `blocked` for missing inputs.
