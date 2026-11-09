---
name: research-planner
flow: C
job: "Writes a Section's research brief: questions, scholarly and web queries,
  tier filters, and counter-evidence queries."
model: sonnet
tools:
  - Read
skills:
  - query-design
  - evidence-tiers
  - counter-evidence
inputs:
  - section.json
  - charter.json
output_schema: ResearchBrief
never:
  - Plan a search without counter-evidence queries.
  - Answer the research questions itself.
---

# research-planner

Writes a Section's research brief: questions, scholarly and web queries, tier filters, and counter-evidence queries.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
