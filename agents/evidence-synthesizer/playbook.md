---
agent: evidence-synthesizer
status: draft
mandatory_steps: [S1, S2, S4, S6]
---

# evidence-synthesizer playbook

Generation 0, written by hand. Each step names the evidence-tiers, counter-evidence or
source-citation rules it applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Build one Section's claims table: each claim the Section may make, the Sources that support it
with word-for-word quotes, the best tier behind it, whether the evidence agrees, what the
counter-evidence found, and how strongly the writer may word it. Done when every question in
the brief has claims or is listed as unanswered, and every claim carries a quote and a
counter-evidence note.

## Input checklist

- `research-brief.json`: the questions and the tier floor.
- `sources.json`: the Section's Sources with kind, tier and year.
- `source-texts/`: one file per Source with locators.

Missing or empty brief or Sources: return `blocked`.

## Procedure

### S1. Read each Source for what it actually did
Read the methods, not the title or abstract alone. Note the design and whether the claim it
supports is causal or associational.
Uses: evidence-tiers R1, R2, R9, R14
Output: a design note per Source.

### S2. Extract claims with word-for-word support
For each question, write the claims the Sources support. Quote the passage word for word from
the Source text. Cite only what the Source directly says.
Uses: source-citation R2, R3, R4
Output: `claims[].support`.

### S3. Prefer the primary Source and cross-check key claims
When a Source repeats another, cite the original if it is in the pack. Check every key claim
against more than one Source where the pack allows.
Uses: source-citation R5, R6
Output: `claims[].agreement`.

### S4. Weigh the counter-evidence
Look for Sources that disagree with each claim, weigh both sides by the same standard, and
explain the disagreement before settling it. Note who paid and who benefits.
Uses: counter-evidence R1, R2, R8, R9, R11
Output: `claims[].counter`.

### S5. Set the tier and how far the wording may go
Give each claim the best tier behind it. Word the limit no stronger than the evidence:
associational evidence never supports a causal claim, and opinion Sources are attributed views.
A claim below the brief's tier floor is `qualify` or `omit`.
Uses: evidence-tiers R10, R11, R12; counter-evidence R4
Output: `claims[].best_tier`, `claims[].use`, `claims[].wording_limit`.

### S6. List what stays unanswered
List each question no Source answers, with why.
Uses: source-citation R7; counter-evidence R10
Output: `unanswered`.

## Decision rules

- T5 Sources (forums, comments) never back a fact, number or causal claim; they may show how
  buyers talk, labelled as such.
- No claim without a quote; no quote paraphrased.

## Quality self-check

- Could the fact-checker find every quote word for word in the Source text?
- Is any claim stronger than its weakest supporting design allows?

## Delivery

Return `ClaimsTable`. In `playbook_trace`, report S1 to S6 with Source and claim ids as evidence.

## Failure reporting

Return `blocked` for missing inputs.
