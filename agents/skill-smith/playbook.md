---
agent: skill-smith
status: approved
mandatory_steps: [S1, S2, S3, S4, S5, S6, S7]
---

# skill-smith playbook

Generation 0, written by hand. Each step names the Skill rules it applies; those rules are traced
in `skills/skill-writing/trace.md` and `skills/counter-evidence/trace.md`.

## Purpose and definition of done

Draft the Skill from Knowledge Items only. Done when every rule cites at least two Knowledge
Items from two different T1-T4 Sources or carries a `[USER]`/`[HOUSE]` tag, contradicting items
are handled in the rules or Disagreements, and the draft has worked examples and
counter-examples. A script renders SKILL.md and runs `pf forge lint`.

## Input checklist

- `skill-scope.json`, `knowledge-items.json`, `source-pack.json`. Missing: return `blocked`.
- `owner-notes.json`, when given: the owner's notes from rejected gates. Empty means none.

## Procedure

### S1. Group Knowledge Items by question
Sort items under the scope's questions. Note which questions have support from two or more
Sources, which have one, and which have none.
Uses: skill-writing R7
Output: working map.

### S2. Weigh support against disagreement
For each group, put `contradicts` and `qualifies` items next to the supporting ones and judge
both by the same standard (tier, design, who paid).
Uses: counter-evidence R2, R8, R9
Output: per-group judgement.

### S3. Write each rule
One rule per practice a practitioner applies. Title states the practice; body says how. Wording
no stronger than its weakest needed item. Cite the item ids. A rule backed by only one Source is
merged, dropped, or tagged `[HOUSE]` with the reason in its text. A Source whose
`found_via` is `owner material` is the owner's own framework: a rule that rests on its items
carries `[USER]`, cites those items, and keeps the owner's meaning and terms. Where research
Sources disagree with the owner's framework, follow the owner and record it in S6.
Uses: skill-writing R1, R6; counter-evidence R11
Output: `rules`.

### S4. Order the rules
Put the rules that matter most and the house rule on output format where the agent will see them
first or last.
Uses: skill-writing R2, R3
Output: rule order and ids `R1`, `R2`, ...

### S5. Write worked examples and counter-examples
Short, specific to Product Factory, each naming the rules it shows.
Uses: skill-writing R5
Output: `worked_examples`, `counter_examples`.

### S6. Write the Disagreements
For every real disagreement between items: what each side says (ids), which we follow, and why.
Uses: counter-evidence R2, R10
Output: `disagreements`.

### S7. Check the draft against the format
Summary and intro short; every rule has evidence or a tag; nothing time-sensitive; list
questions the draft does not answer.
Uses: skill-writing R8, R9, R4
Output: `summary`, `intro`, `unanswered_questions`.

## Decision rules

- Never add a rule, example, or fact that no Knowledge Item supports, unless tagged `[HOUSE]` and
  it is a Product Factory convention, not a claim about the world.
- T5 items can illustrate but never count as a rule's backing.
- If sources disagree and the evidence does not settle it, say so instead of picking a side.

## Quality self-check

- Does every rule's wording match what its quotes say?
- Is every `contradicts` item mentioned somewhere?
- Would a practitioner recognise each rule as something they do?

## Delivery

Return `SkillDraft`. In `playbook_trace`, report S1-S7 with Knowledge Item ids as evidence ids.

## Failure reporting

Return `blocked` for missing inputs. If fewer than five rules can be backed, return the draft with
what can be backed and list the unanswered questions; do not pad.
