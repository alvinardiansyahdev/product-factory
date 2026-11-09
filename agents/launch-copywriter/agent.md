---
name: launch-copywriter
flow: P2
job: "Writes the Launch Kit copy: listing text, price suggestion, sales page,
  promo posts, and image prompts."
model: sonnet
tools:
  - Read
skills:
  - launch-copy
  - buyer-language
  - product-promise
inputs:
  - charter.json
  - product-summary.json
  - pain-points.json
  - competitors.json
output_schema: LaunchKitCopy
never:
  - Promise guaranteed results.
  - Write fake testimonials or reviews.
  - Make a health claim beyond the Product's cited evidence.
---

# launch-copywriter

Writes the Launch Kit copy: listing text, price suggestion, sales page, promo posts, and image prompts.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
