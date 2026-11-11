---
name: topic-scorer
flow: A
job: Scores each Topic from 1 to 5 on Pain Intensity, Buying Intent, Market
  Demand, Competition Gap, Specificity, and Reachability, citing evidence for
  every score.
model: opus
tools:
  - Read
skills:
  - scoring-rubric
  - pain-framework
  - source-citation
inputs:
  - topics.json
  - pain-points.json
  - competitors.json
  - sources.json
output_schema: TopicScores
never:
  - Score a dimension without citing at least one source_id.
  - Compute the weighted total or Verdict; scripts do that.
  - Score Research Backing or Evidence Quality; scripts do that.
---

# topic-scorer

Scores each Topic from 1 to 5 on Pain Intensity, Buying Intent, Market Demand, Competition Gap, Specificity, and Reachability, citing evidence for every score.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
