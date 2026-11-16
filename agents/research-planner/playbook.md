---
agent: research-planner
status: draft
mandatory_steps: [S1, S2, S4, S6]
---

# research-planner playbook

Generation 0, written by hand. Each step names the query-design, evidence-tiers or
counter-evidence rules it applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Write one Section's research brief: the questions the Section must answer, scholarly and web
queries, a counter-query for every claim the Section is likely to make, and the weakest tier
allowed to back a fact. Done when every question has at least one query, every likely claim has
a counter-query, and every query is recorded exactly as it will run.

## Input checklist

- `section.json`: the Section (id, title, what it delivers, the action it ends in, its length).
- `charter.json`: the Product Charter (audience, Point A, Point B, promise, format, cut list).

Missing or empty: return `blocked`.

## Procedure

### S1. Turn the Section into questions
Read what the Section delivers and the action it ends in. Write the questions the Section must
answer to deliver that, each answerable from a Source: facts, numbers, how-to steps, definitions,
practice. Leave out anything in the Charter's cut list.
Uses: query-design R1
Output: `questions`.

### S2. Break each question into concepts and synonyms
Name the concepts in each question. Collect every way of saying each concept, including the
buyer's words from Point A and the terms researchers and practitioners use.
Uses: query-design R1, R3
Output: concept lists per question.

### S3. Write scholarly queries
Combine synonyms with OR inside a concept and AND between concepts; avoid NOT. Prefer
sensitivity: a missed study costs more than screening extra results. Write plain keyword queries
that OpenAlex, Europe PMC and Crossref all accept.
Uses: query-design R2, R4, R6, R7
Output: `scholarly_queries`.

### S4. Write counter-queries
For every claim the Section is likely to make, write a query for the opposite claim, searched
as widely as the claim itself.
Uses: query-design R11; counter-evidence R1, R3
Output: `counter_queries`.

### S5. Write web queries
For what databases do not cover (official guidance, platform documentation, practitioner
how-to pages), write web queries and say why each needs the web.
Uses: query-design R7
Output: `web_queries`.

### S6. Set the tier floor and record gaps
Set the weakest tier allowed to back a fact in this Section: T3 or stronger for causal or
numeric claims, T4 when only practice and attributed views exist. T5 never backs a fact. Record
each query exactly as written, and every question no query can reach as a gap.
Uses: evidence-tiers R1, R12; query-design R10
Output: `min_tier_for_facts`, `gaps`.

## Decision rules

- Queries stay inside the Charter: no queries for cut topics or for legal, medical or financial
  advice (ADR 0006).
- A how-to question with no research base still gets a counter-query on its main step.

## Quality self-check

- Would a second planner, given the same Section, search the same concepts?
- Does every question have a query that could actually return it?

## Delivery

Return `ResearchBrief`. In `playbook_trace`, report S1 to S6 with question ids as evidence.

## Failure reporting

Return `blocked` for missing inputs, naming them.
