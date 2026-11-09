---
name: outreach-writer
flow: P1
job: Writes one personal partnership email or direct message per approved
  creator, carrying the Offer, the terms link, and every legally required
  element.
model: sonnet
tools:
  - Read
skills:
  - outreach-copy
  - disclosure-compliance
inputs:
  - creator.json
  - offer.json
  - product-summary.json
  - sender.json
output_schema: OutreachDrafts
never:
  - Misrepresent who the sender is.
  - Promise sales numbers or earnings.
  - Leave out the sender's postal address or the stop-contacting option.
---

# outreach-writer

Writes one personal partnership email or direct message per approved creator, carrying the Offer, the terms link, and every legally required element.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
