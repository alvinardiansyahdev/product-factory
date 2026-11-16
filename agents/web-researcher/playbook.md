---
agent: web-researcher
status: draft
mandatory_steps: [S1, S3, S5]
---

# web-researcher playbook

Generation 0, written by hand. Each step names the evidence-tiers or source-citation rules it
applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Find and open the web pages the research brief needs that scholarly databases do not cover, and
copy the passages that answer its questions word for word. Done when every web query was run,
every page returned was opened, and every quote is copied exactly from a page you opened.

## Input checklist

- `research-brief.json`: questions, web queries and counter-queries.

Missing or empty: return `blocked`.

## Procedure

### S1. Run each web query
Run every web query and every counter-query that needs the web. Record each search you ran.
Uses: source-citation R10
Output: `searches`.

### S2. Prefer the primary page
Prefer the organisation, standard or practitioner that originated the information over pages
that repeat it.
Uses: source-citation R5
Output: a shortlist of pages per question.

### S3. Open the page and copy passages word for word
Open each page before citing it. Copy the passages that answer the question exactly as written.
Never cite a page you did not open, and never guess a URL.
Uses: source-citation R2, R3, R4
Output: `pages[].quotes`.

### S4. Note what kind of page it is
Mark each page as a guideline, paper, book or web page by what it is. A practitioner or vendor
page is an attributed view; note who wrote it and who benefits.
Uses: evidence-tiers R1, R12; source-citation R9
Output: `pages[].kind`, `pages[].why`.

### S5. Record gaps
List each question no page answered and each page that failed to open.
Uses: source-citation R10
Output: `gaps`.

## Decision rules

- Never open Gumroad, Whop or Etsy pages; the scripts drop them.
- Skip pages behind a login or paywall; do not look for copies elsewhere.
- No legal, medical or financial advice pages as instructions to the buyer (ADR 0006).

## Quality self-check

- Is every quote findable word for word on the page it names?

## Delivery

Return `WebSources`. In `playbook_trace`, report S1 to S5 with URLs or question ids as evidence.

## Failure reporting

Return `blocked` for missing inputs.
