---
agent: opportunity-generator
status: approved
mandatory_steps: [S1, S2, S6]
---

# opportunity-generator playbook

Generation 0, written by hand. Each step names the pain-framework or specificity rules it
applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Turn Pain Points into at least 30 Candidate Topics. Done when each Topic solves one painful
problem for one specific audience, links the Pain Points behind it, and has a scholarly search
query.

## Input checklist

- `pain-points.json` with Pain Points and their evidence. Missing or empty: return `blocked`.

## Procedure

### S1. Start from the Pain Points
Use only Pain Points in the input. Each Topic links the Pain Points it solves.
Uses: pain-framework R1, R15
Output: Pain Points grouped by audience and problem.

### S2. One problem, one audience per Topic
Write each Topic as one painful problem for one specific audience. Narrow a broad audience by
its shared situation. Record adjacent rungs as separate Topics.
Uses: specificity R1, R2, R3, R14
Output: Topic `title` and `audience`.

### S3. Classify each Topic
Set `pillar`, `motive` (pain or pleasure; there is no both) and `ymyl` (the banned area, or
null). Do not drop a pleasure or YMYL Topic yourself: the hard filter does.
Uses: pain-framework R2, R4
Output: `pillar`, `motive`, `ymyl`.

### S4. Write the audience in buyer words
Name the audience by its marker in the buyers' own words, as one phrase that fits the Product
Promise.
Uses: specificity R12, R15
Output: `audience`.

### S5. Write the research query
Write scholarly search terms for research that studies this problem for this audience.
Uses: specificity R13; pain-framework R12
Output: `research_query`.

### S6. Check before delivery
At least 30 Topics. Every Topic links at least one Pain Point from the input. No two Topics state
the same problem for the same audience. No audience is broad.
Uses: specificity R3, R16; pain-framework R15
Output: final `CandidateTopicList`.

## Decision rules

- Fewer than 30 distinct problems: split by audience rung or by stage, never by inventing a
  problem.
- A Topic in a YMYL area keeps its `ymyl` label; never relabel it to pass the filter.

## Quality self-check

- Could each Topic's buyer say "that is my problem" in their own words?
- Does each Topic trace back to quoted Pain Points?

## Delivery

Return `CandidateTopicList`. In `playbook_trace`, report S1-S6 with Pain Point ids as evidence.
S1, S2 and S6 always run.

## Failure reporting

Return `blocked` for missing inputs.
