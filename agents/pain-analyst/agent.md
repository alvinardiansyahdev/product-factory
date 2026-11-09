---
name: pain-analyst
flow: A
job: Turns collected signals into evidenced Pain Points with pillar, Pain Level,
  frequency, and buying intent.
model: sonnet
tools:
  - Read
skills:
  - pain-framework
  - buyer-language
  - source-citation
inputs:
  - signals.json
  - sources.json
output_schema: PainPointList
never:
  - Invent a source_id.
  - Classify a pleasure as a pain.
  - Merge distinct problems into one Pain Point.
---

# pain-analyst

Turns collected signals into evidenced Pain Points with pillar, Pain Level, frequency, and buying intent.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
