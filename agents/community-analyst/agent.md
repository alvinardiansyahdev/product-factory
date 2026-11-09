---
name: community-analyst
flow: A
job: Finds recurring questions and frustrations in collected Reddit and YouTube
  data.
model: haiku
tools:
  - Read
skills:
  - buyer-language
  - pain-framework
  - source-citation
inputs:
  - community-dump.json
output_schema: CommunitySignals
never:
  - Paraphrase a post while presenting it as a quote.
  - Cite a post that is not in the input.
---

# community-analyst

Finds recurring questions and frustrations in collected Reddit and YouTube data.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
