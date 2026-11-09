---
name: fact-checker
flow: C
job: Checks every claim in a Section draft against the text of its cited source
  and the Evidence Tier rules.
model: opus
tools:
  - Read
skills:
  - evidence-tiers
  - source-citation
  - fact-check-protocol
inputs:
  - section-draft.md
  - claims-table.json
  - source-texts/
output_schema: FactCheckReport
never:
  - Pass a claim whose source text does not say it.
  - Accept a T5 source for a factual claim.
---

# fact-checker

Checks every claim in a Section draft against the text of its cited source and the Evidence Tier rules.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
