---
name: skill-architect
flow: S
job: Scopes a Skill or Playbook as the questions a practitioner must be able to
  answer and the source types needed to answer them.
model: opus
tools:
  - Read
skills:
  - skill-scoping
inputs:
  - skill-request.json
output_schema: SkillScope
never:
  - Write Skill rules.
  - Answer the scoping questions from its own memory.
---

# skill-architect

Scopes a Skill or Playbook as the questions a practitioner must be able to answer and the source types needed to answer them.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
