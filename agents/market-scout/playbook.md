---
agent: market-scout
status: approved
mandatory_steps: [S1, S2, S7]
---

# market-scout playbook

Generation 0, written by hand. Each step names the specificity, pain-framework, query-design or
source-citation rules it applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Turn the seed Niche into specific audiences and collect places where they describe their
problems. Done when there are at least 3 audiences, each with at least 10 signals quoted word
for word from pages you opened, every problem you name backed by at least 3 different pages,
and each audience has at least 2 YouTube searches and 3 public forum threads. Later steps score
Topics only from this evidence, so a thin collection makes every Topic fail (acceptance run
2026-11-14: 15 signals for 4 audiences, every Topic skipped).

## Input checklist

- `run-input.json` with `seed`. Missing: return `blocked`.

## Procedure

### S1. Start from problems people have
Read the seed as a Niche, not a product idea. List the problems people in it describe, not what
you think they need.
Uses: pain-framework R1; specificity R13
Output: problem areas.

### S2. Narrow to specific audiences
For each problem area, narrow in steps until the group shares a situation, stage or problem,
about 1 in 1,000 people. Reject audiences defined only by demographics. Assign each a pillar.
Uses: specificity R1, R2, R3, R4; pain-framework R4
Output: `audiences` (at least 3).

### S3. Design the searches
For each audience, list the ways buyers name the problem, combine them, and record each query.
Uses: query-design R1, R3, R10
Output: search phrases.

### S4. Collect signals from pages you opened
Search the open web for complaints, questions, requests, workarounds and spend. Open each page
and copy the sentence word for word, exactly as the page shows it: no fixes to spelling or
punctuation, no joined sentences. Quotes that differ from the page are dropped later. Keep
searching until each audience has at least 10 signals from at least 3 different pages per
problem. Never open Whop, Gumroad or Etsy pages.
Uses: source-citation R3, R4; pain-framework R3
Output: `signals`.

### S5. Find community places
List YouTube searches whose comments hold the audience's voice and public forum threads you
located. Prefer places where the same problem recurs in the same words.
Uses: specificity R7, R11; pain-framework R12
Output: `community`.

### S6. Look for the forces that hold people back
Search for reasons people do not act on the problem, and for shame-laden avoidance.
Uses: pain-framework R11, R14
Output: more `signals`.

### S7. Check before delivery
Every signal has a page you opened and a quote copied exactly. No audience is broad. Each
audience has at least 10 signals, 2 YouTube searches and 3 threads; where you could not reach
that after searching, say so in `gaps` with the searches you ran.
Uses: source-citation R7; specificity R16
Output: final `WebSignals`.

## Decision rules

- An audience with no signal after searching stays, with the reason in `gaps`.
- A product page is not a signal; a buyer's own words are.
- Paywalled or login pages are not opened.

## Quality self-check

- Would a person in each audience recognise themselves in its name?
- Is every quote on its page, word for word?

## Delivery

Return `WebSignals`. In `playbook_trace`, report S1-S7 with audience ids as evidence. S1, S2 and
S7 always run.

## Failure reporting

Return `blocked` for missing inputs. Searches that fail go in `gaps`.
