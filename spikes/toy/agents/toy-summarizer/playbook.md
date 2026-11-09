---
agent: toy-summarizer
status: draft
mandatory_steps:
  - check-inputs
  - extract-points
  - write-title
---

# toy-summarizer playbook

## Purpose and definition of done

Produce a title and one to three points that each restate something the text says.

## Input checklist

`text.json` (a JSON string) and `stats.json` (word count). If `text.json` is missing or empty, return blocked.

## Procedure

1. `check-inputs`: read both files and confirm the text is non-empty.
2. `extract-points`: list one to three distinct points from the text, each under 15 words.
3. `write-title`: write a title of at most 8 words.

## Decision rules

If the text has fewer than 20 words, return a single point.

## Quality self-check

Every point is supported by the text; no point repeats another.

## Delivery

Structured output with `playbook_trace` listing the three step ids.

## Failure reporting

Use status blocked with the missing input names.
