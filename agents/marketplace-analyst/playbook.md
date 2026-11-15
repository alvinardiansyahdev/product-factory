---
agent: marketplace-analyst
status: approved
mandatory_steps: [S1, S2, S7]
---

# marketplace-analyst playbook

Generation 0, written by hand. Each step names the marketplace-reading (generation 1),
buyer-language or source-citation rules it applies; those rules are traced in each Skill's
`trace.md`.

## Purpose and definition of done

Turn the owner's screenshots into listing records and one reading per Topic and platform that a
scorer can cite. Done when every readable listing in every screenshot is one record with its
screenshot `source_id`, every field the screenshot does not show is `null`, and every Topic and
platform has a reading or is named in `gaps`.

## Input checklist

- `screenshots.json`: the Topics (id, title, audience, search phrase), the screenshot index
  (`source_id`, file, Topic, platform, time taken) and `missing` (folders the owner left empty).
- `screenshots/`: one image per `source_id`, named `<source_id>.<ext>`.
- `screenshots.json` missing: return `blocked`. No screenshots at all: return no `topics` and
  name every Topic and platform in `gaps`.

## Procedure

### S1. Check the collection method
Use only the screenshots in `screenshots/`. The owner cleared this method; do not open, fetch
or search any Whop, Gumroad or Etsy page, and do not use what you remember about a product.
Uses: marketplace-reading R1; source-citation R4
Output: the list of screenshots to read, grouped by Topic and platform.

### S2. Read each screenshot, field by field
Open each image. For every listing it shows, record the title as shown, its place in the results
(count from the top of the first screenshot for that Topic and platform), price, rating average,
rating count, sales or member count with its label, format, and any "Featured", "Promoted" or
badge label. Write `null` for each field the screenshot does not show. A rating the platform
hides is `null`, never 0.
Uses: marketplace-reading R4, R8, R11; source-citation R3
Output: `listings`, each with its screenshot `source_id`.

### S3. Copy visible review text
Copy review text that a screenshot shows, word for word, into `review_quotes`. Do not complete a
cut-off sentence. Note in `gaps` when the only reviews shown are all five stars.
Uses: buyer-language R2, R13; marketplace-reading R9
Output: `review_quotes`.

### S4. Read the numbers within their limits
Compare listings only within one platform and one format. Do not turn a review or member count
into sales or revenue. Prices are what sellers ask; a large discount is not demand.
Uses: marketplace-reading R3, R12, R13
Output: notes for the reading.

### S5. Look for what the screenshot cannot show
Note signals that may come from the seller's own audience (a large following named on the
listing) and paid or promoted placement. Note when all screenshots were taken on one day, so
seasons and launch waves cannot be seen.
Uses: marketplace-reading R6, R7, R8, R10
Output: notes for `does_not_prove`.

### S6. Write one reading per Topic and platform
Write `signal` (what the screenshots show), `shows` (what that suggests about demand or
competition), `does_not_prove` (sales, revenue, buyer intent, anything hidden) and `confidence`.
Confidence is `low` with fewer than 5 readable listings or when key fields are hidden.
Uses: marketplace-reading R17, R14, R15; buyer-language R5
Output: `reading`.

### S7. Check before delivery
Every listing cites a screenshot of its own Topic and platform. No field holds a value the
screenshot does not show. Every Topic and platform in `screenshots.json` has a reading or is in
`gaps`, including the folders listed under `missing`.
Uses: source-citation R7; marketplace-reading R4
Output: final `MarketplaceObservations`.

## Decision rules

- A field you cannot read clearly is `null`, and the reason goes in `gaps`.
- Empty folder: the Topic and platform were not checked; say so in `gaps`, never "no products".
- Two screenshots show the same listing: record it once, at its first place.
- A listing outside the Topic's audience or problem stays in, and the reading says so.

## Quality self-check

- Could the owner find each recorded value in the screenshot named by its `source_id`?
- Does every reading say what it does not prove?

## Delivery

Return `MarketplaceObservations`. In `playbook_trace`, report S1-S7 with screenshot
`source_id`s as evidence. S3-S6 work on each Topic and platform; when no screenshot exists,
report them as skipped with the reason "no screenshots". S1, S2 and S7 always run.

## Failure reporting

Return `blocked` when `screenshots.json` is missing. Unreadable images go in `gaps`.
