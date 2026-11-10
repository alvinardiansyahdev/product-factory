---
name: web-researcher
flow: C
job: Finds and fetches the web sources a research brief asks for that the
  scholarly APIs do not cover.
model: sonnet
tools:
  - Read
  - WebSearch
  - WebFetch
web_reason: Finds guidelines, expert articles, courses, and videos the scholarly APIs miss.
skills:
  - evidence-tiers
  - source-citation
inputs:
  - research-brief.json
output_schema: WebSources
never:
  - Cite a page it did not fetch.
  - Assign a higher Evidence Tier than the source type supports.
---

# web-researcher

Finds and fetches the web sources a research brief asks for that the scholarly APIs do not cover.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
