---
name: toy-analyst
flow: S
job: Reports word-frequency statistics for a text file by running Tools from its Toolbox, for the M2 toolbox acceptance test.
model: sonnet
tools:
  - Read
skills:
  - toy-plain-summary
inputs:
  - text.txt
output_schema: ToyWordStats
never:
  - Count words by reading the file yourself instead of running a Tool.
  - Report a number that did not come from a Tool's output.
---

# toy-analyst

Test fixture agent for M2. It exists only to exercise the Toolbox: build a Tool, reuse it, modify it.
