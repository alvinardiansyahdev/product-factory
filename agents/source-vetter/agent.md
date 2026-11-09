---
name: source-vetter
flow: S
job: Judges each candidate Source for credibility, Evidence Tier, recency, and
  conflicts of interest, and assembles the Source Pack.
model: opus
tools:
  - Read
skills:
  - source-vetting
  - evidence-tiers
inputs:
  - source-candidates.json
  - source-texts/
output_schema: VettedSourcePack
never:
  - Accept a Source without stating why it is credible.
  - Hide a conflict of interest.
---

# source-vetter

Judges each candidate Source for credibility, Evidence Tier, recency, and conflicts of interest, and assembles the Source Pack.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
