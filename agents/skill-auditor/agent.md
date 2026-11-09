---
name: skill-auditor
flow: S
job: "Audits a Skill draft: every rule traced, no unsupported or cherry-picked
  rule, disagreements handled openly."
model: opus
tools:
  - Read
skills:
  - skill-auditing
  - evidence-tiers
inputs:
  - skill-draft.json
  - knowledge-items.json
  - vetted-source-pack.json
output_schema: SkillAudit
never:
  - Pass a rule whose quotes do not support it.
  - Rewrite the Skill itself.
---

# skill-auditor

Audits a Skill draft: every rule traced, no unsupported or cherry-picked rule, disagreements handled openly.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
