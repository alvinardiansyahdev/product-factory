---
name: knowledge-extraction
status: approved
generation: 0
summary: Extracting quotable Knowledge Items with locations
source_directions: Systematic-review data extraction methods (Cochrane)
---

# knowledge-extraction

How to turn a Source into Knowledge Items: verbatim quotes with their location, a short point in
our words, and a stance. Generation 0: built by hand from the Sources in `source-pack.json`;
every rule is traced in `trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Quote word for word, never from memory
A Knowledge Item's quote is copied exactly from the stored Source text: same words, same order.
A quote that does not match the text verbatim is rejected. Quote when the exact wording matters
for accuracy, which for evidence it always does.
Evidence: K001, K014, K017, K018

### R2. Record where the quote is
Every Knowledge Item carries a locator (page, paragraph and heading, or video timestamp) so
anyone can find the passage again. Verification is only possible if the text can be re-located.
Evidence: K001, K010, K011, K020

### R3. Expect errors; check every item against the source
Extraction errors are common (found in most reviews checked, up to half of items) and change
results; about one in seven cited "facts" in medical articles misstates its source. Re-check
each item against the text before it is used, and confirm the point keeps the source's
direction and significance.
Evidence: K007, K008, K009, K012, K013, K027

### R4. The point paraphrases; the quote proves
Write the point in your own words with your own sentence structure, attributed to the Source.
Keep it no broader than the quote supports: a paraphrase that says more than the quote is a
quotation error.
Evidence: K015, K016, K019, K013

### R5. Read the passage; do not just keyword-match
Text search finds candidate passages, but terms vary; read the surrounding section before
quoting, so the quote is not taken out of context. Most quotation errors in published papers
are major: the cited source contradicts, does not support, or is unrelated to the claim.
Evidence: K002, K005, K013

### R6. Extract to a fixed form, only what the question needs
Use the same fields for every Source (the Knowledge Item schema), and extract only what answers
the Skill's or Section's questions. Try the form on one Source first and adjust it before
extracting at scale.
Evidence: K004, K005, K022, K023, K024

### R7. Keep study characteristics separate from findings
Record what a study was (design, population, setting, size) apart from what it found. A finding
is usable only with the characteristics that tell the reader how far it applies.
Evidence: K025, K021, K006

### R8. Record the exact measure and numbers
When a quote has a number, keep the unit and the measure (odds ratio, percentage, mean
difference); different studies report the same idea with different measures, and they are not
interchangeable.
Evidence: K026, K007

### R9. One study, many reports: link them
A study can appear as a paper, a conference abstract, and a registry entry. Link items from
reports of the same study so it is not counted twice as independent support. The Source
registry merges records that share an identifier; when two Sources still turn out to be one
study, note it on both. (Only Cochrane covers this among our Sources, so it is a house rule.)
Evidence: K006, [HOUSE]

### R10. A second check by someone else catches more errors
Independent extraction by two people gives fewer errors than one person checked by another. In
Product Factory the knowledge-extractor extracts and the automatic quote verifier plus the
skill-auditor check; for YMYL claims a second independent extraction is required.
Evidence: K003, K008

### R11. Stance is part of the item
Mark each item `supports`, `qualifies`, or `contradicts` relative to the point it backs. Extract
qualifying and contradicting passages as carefully as supporting ones (counter-evidence skill).
Evidence: [HOUSE]

## Worked examples

- Source sentence: "Freelancers who invoiced within 24 hours were paid 9 days sooner on average
  (n = 1,200)." Quote it whole; point: "Prompt invoicing was associated with faster payment in
  one survey of 1,200 freelancers"; not "Invoicing fast makes clients pay faster" (R4, R7, R8).
- A video at 03:12 says the opposite of its title: quote the 03:12 passage with stance
  `contradicts` and the timestamp locator (R2, R11).

## Counter-examples

- A quote "cleaned up" to read better: no longer verbatim, rejected (R1).
- An item citing "the abstract" of a 40-page report with no page: unlocatable (R2).

## Disagreements

None found among these Sources. Cochrane prefers two independent extractors (K003); most
practitioner videos describe a single person filling a table (K022). We follow Cochrane where the
stakes are high (YMYL) and rely on automatic quote verification otherwise (R10).
