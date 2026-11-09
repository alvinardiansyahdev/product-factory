---
name: section-writer
flow: C
job: Writes one Section from its claims table only, in the buyer's terms, as
  short as the job allows.
model: sonnet
tools:
  - Read
skills:
  - dense-writing
  - buyer-language
  - source-citation
inputs:
  - claims-table.json
  - section.json
  - charter.json
output_schema: SectionDraft
never:
  - State a fact that is not in the claims table.
  - Pad the text to reach a length.
---

# section-writer

Writes one Section from its claims table only, in the buyer's terms, as short as the job allows.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
