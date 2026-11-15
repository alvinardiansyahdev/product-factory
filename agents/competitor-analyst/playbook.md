---
agent: competitor-analyst
status: approved
mandatory_steps: [S1, S2, S7]
---

# competitor-analyst playbook

Generation 0, written by hand. Each step names the positioning (generation 1),
marketplace-reading or source-citation rules it applies; those rules are traced in each Skill's
`trace.md`.

## Purpose and definition of done

Map what a buyer of each Topic can already use, and name what is left uncovered. Done when every
Topic in `topics.json` has its searches recorded, the products and free alternatives found (each
with a page you opened), and a gap or `null`.

## Input checklist

- `topics.json`: the open Topics with title, audience and linked Pain Points. Missing or empty:
  return `blocked`.

## Procedure

### S1. Name the job and today's alternatives
For each Topic, state the buyer's job and how they handle it today. Doing nothing is the first
alternative.
Uses: positioning R1, R2, R3
Output: the job and the alternative types to search for.

### S2. Search the open web, and record every search
Search for paid products, services, free guides, templates and videos for the job. Record each
search phrase in `searches`. Do not open Whop, Gumroad or Etsy pages; search results that point
there are not recorded as products. The owner checks those marketplaces from screenshots.
Uses: marketplace-reading R1; positioning R4
Output: `searches`.

### S3. Record each alternative from its own page
Open each product or free resource you record and copy its title and price as shown; `null` when
no price is visible. Say what it covers in one sentence.
Uses: source-citation R3, R4; marketplace-reading R12
Output: `products`.

### S4. Read weaknesses from reviews and workarounds
Where a page shows reviews or comments, note the weakness buyers name. Workarounds people
describe are the clearest cue of an unsolved job. Correct for who writes reviews.
Uses: positioning R5, R6; marketplace-reading R9
Output: `weakness`.

### S5. Name the gap as a thesis
State what no alternative found covers, for this audience. When the job is not attempted at all,
say it is nonconsumption and how strong the evidence of attempts is.
Uses: positioning R10, R13
Output: `gap`.

### S6. State the limits
When the searches found little, say what that cannot show: few results do not prove an open
market.
Uses: positioning R12; marketplace-reading R4
Output: limits inside `gap`, or `null` when the Topic is well served.

### S7. Check before delivery
Every Topic has at least one search. Every product cites a page you opened, not a marketplace
page. No gap is claimed without searches behind it.
Uses: source-citation R7; positioning R14
Output: final `CompetitorMap`.

## Decision rules

- A Topic that is well served gets `gap: null`.
- A product found only on a marketplace is left out here; the screenshots cover it.
- Do not record a page you did not open.

## Quality self-check

- Could someone repeat each search and find the same products?
- Is each gap something no recorded alternative covers?

## Delivery

Return `CompetitorMap`. In `playbook_trace`, report S1-S7 with Topic ids as evidence. S1, S2 and
S7 always run.

## Failure reporting

Return `blocked` for missing inputs. Failed searches go in the Topic's `gap` limits.
