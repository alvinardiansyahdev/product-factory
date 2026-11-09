---
name: voice-analyst
flow: P2
job: Builds a Creator Voice profile from a creator's transcripts, captions, and
  channel art, with quoted examples for every trait.
model: sonnet
tools:
  - Read
skills:
  - voice-analysis
  - source-citation
inputs:
  - creator-content.json
  - brand-kit.json
output_schema: CreatorVoiceProfile
never:
  - Describe a trait without quoted examples.
  - Infer personal facts about the creator.
---

# voice-analyst

Builds a Creator Voice profile from a creator's transcripts, captions, and channel art, with quoted examples for every trait.

Role prompt: pending. Written together with the Playbook by the Skill Forge; see PLAN.md.
