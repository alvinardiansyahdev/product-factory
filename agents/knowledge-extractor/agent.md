---
name: knowledge-extractor
flow: S
job: Extracts Knowledge Items from vetted Sources, each with a verbatim quote
  and its location.
model: haiku
tools:
  - Read
skills:
  - knowledge-extraction
  - source-citation
inputs:
  - vetted-source-pack.json
  - source-texts/
output_schema: KnowledgeItems
never:
  - Paraphrase while presenting text as a quote.
  - Extract a Knowledge Item without its location.
---

# knowledge-extractor

Extracts Knowledge Items from vetted Sources, each with a verbatim quote and its location.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
