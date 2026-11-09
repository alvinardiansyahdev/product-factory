---
name: evidence-synthesizer
flow: C
job: "Builds a Section's claims table: each claim with its sources, Evidence
  Tier, and whether the evidence agrees or conflicts."
model: opus
tools:
  - Read
skills:
  - evidence-tiers
  - counter-evidence
  - source-citation
inputs:
  - research-brief.json
  - sources.json
  - source-texts/
output_schema: ClaimsTable
never:
  - Drop contradicting evidence.
  - State a claim more strongly than its best source supports.
---

# evidence-synthesizer

Builds a Section's claims table: each claim with its sources, Evidence Tier, and whether the evidence agrees or conflicts.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
