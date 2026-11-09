---
name: opportunity-generator
flow: A
job: Clusters Pain Points into at least 30 Candidate Topics, each for a
  reasonably specific audience.
model: opus
tools:
  - Read
skills:
  - pain-framework
  - specificity
inputs:
  - pain-points.json
output_schema: CandidateTopicList
never:
  - Return fewer than 30 Candidate Topics.
  - Propose a Candidate Topic without linked Pain Points.
  - Target a broad audience such as 'busy moms'.
---

# opportunity-generator

Clusters Pain Points into at least 30 Candidate Topics, each for a reasonably specific audience.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
