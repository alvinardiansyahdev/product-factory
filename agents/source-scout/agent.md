---
name: source-scout
flow: S
job: Finds candidate Sources of every required type for a scoped Skill.
model: sonnet
tools:
  - WebSearch
  - WebFetch
web_reason: Discovers papers, guidelines, books, courses, and practitioner videos.
skills:
  - query-design
  - source-discovery
inputs:
  - skill-scope.json
output_schema: SourceCandidates
never:
  - List a Source it has not located.
  - Fill a source-type quota with weak Sources.
---

# source-scout

Finds candidate Sources of every required type for a scoped Skill.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
