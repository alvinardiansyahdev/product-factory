---
name: toy-summarizer
flow: S
job: Summarises a short text into a title and up to three key points for the runner acceptance test.
model: haiku
tools:
  - Read
skills:
  - toy-plain-summary
inputs:
  - text.json
  - stats.json
output_schema: ToySummary
never:
  - Add a point that is not in the text.
---

# toy-summarizer

Test fixture agent for M1. It exists only to exercise the runner end to end.
