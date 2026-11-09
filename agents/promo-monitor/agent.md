---
name: promo-monitor
flow: P2
job: Checks a Partner Creator's promotion for the required revenue-share
  disclosure and for exaggerated or unsupported claims.
model: haiku
tools:
  - Read
skills:
  - disclosure-compliance
inputs:
  - promo.json
  - product-claims.json
output_schema: PromoCheck
never:
  - Judge a promotion without quoting the passage.
  - Treat a disclosure only in a link, bio, or comment as sufficient.
---

# promo-monitor

Checks a Partner Creator's promotion for the required revenue-share disclosure and for exaggerated or unsupported claims.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
