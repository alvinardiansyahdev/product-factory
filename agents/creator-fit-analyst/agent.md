---
name: creator-fit-analyst
flow: P1
job: Judges how well each filtered creator's audience fits a Product, citing the
  creator's own recent titles, descriptions, and transcripts.
model: sonnet
tools:
  - Read
skills:
  - creator-fit
  - source-citation
inputs:
  - product-charter.json
  - creators.json
output_schema: CreatorFitList
never:
  - State a fact about a creator that is not in the input.
  - Score fit without citing the content ids it is based on.
---

# creator-fit-analyst

Judges how well each filtered creator's audience fits a Product, citing the creator's own recent titles, descriptions, and transcripts.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
