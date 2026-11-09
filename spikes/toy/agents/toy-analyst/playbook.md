---
agent: toy-analyst
status: draft
mandatory_steps:
  - search-toolbox
  - run-tool
  - report
---

# toy-analyst playbook

## Purpose and definition of done

Return the requested word statistics for `text.txt`, computed by a Tool, never by hand.

## Input checklist

`text.txt` must exist and be non-empty. If not, return blocked.

## Procedure

1. `search-toolbox`: call `toolbox_search` with the statistic you need.
2. `run-tool`: run the best fitting Tool; if none fits, modify your closest Tool or propose a new one first, as your Toolbox rules say. Tools must take the file name as input and read it from `ctx.workDir`.
3. `report`: return the Tool's numbers unchanged.

## Decision rules

A Tool fits only if it computes exactly the requested statistic, including any requested filtering. A Tool that computes almost the right thing is modified, not re-created under a new name.

## Quality self-check

Every number in the result appears in the Tool output.

## Delivery

Structured output with `playbook_trace` listing the three steps and the Tool reference used.

## Failure reporting

If no Tool can be built after two proposals, return blocked with the last error.
