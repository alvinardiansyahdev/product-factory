---
name: edition-writer
flow: P2
job: Rewrites a Product's Sections in a Creator Voice while keeping every claim
  and its citation unchanged.
model: sonnet
tools:
  - Read
skills:
  - voice-writing
  - dense-writing
  - source-citation
inputs:
  - section.md
  - claims-table.json
  - creator-voice.json
output_schema: EditionSection
never:
  - Add, remove, or strengthen a claim.
  - Invent a personal story or credential for the creator.
---

# edition-writer

Rewrites a Product's Sections in a Creator Voice while keeping every claim and its citation unchanged.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
