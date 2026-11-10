---
name: query-design
status: approved
generation: 0
summary: Building search queries that find the evidence that exists
source_directions: Cochrane Handbook ch. 4; PICO; PubMed/MeSH help
---

# query-design

How to turn a question into search queries that find the relevant evidence, for each database
or platform we search. Generation 0: built by hand from the Sources in `source-pack.json`; every
rule is traced in `trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Start from the question's concepts
Write the question, then split it into its main concepts (for interventions: Population,
Intervention, Comparison, Outcome; PICO). Use at least two concepts. Keep a concept grid: one
column per concept, its terms underneath. Do not put every element in the query: outcomes and
comparators are often missing from titles, abstracts, and indexing, so searching them drops
relevant studies. Usually: population AND intervention (AND study design when needed).
Evidence: K003, K004, K005, K020, K028, K031

### R2. Prefer sensitivity: missing evidence costs more than screening
Design the first query to find nearly everything relevant, accepting many irrelevant hits; narrow
later by screening. PICO-style queries find more than narrower tools (SPIDER), which miss papers.
Evidence: K001, K015, K016

### R3. Collect every way of saying each concept
For each concept list synonyms, related terms, abbreviations, singular and plural, and British and
American spellings. Mine relevant articles and database thesauri for more terms.
Evidence: K021, K029, K030, K020

### R4. OR inside a concept, AND between concepts, avoid NOT
Join a concept's terms with OR inside parentheses; join concepts with AND. Without parentheses
the database may combine terms in an order you did not intend. Avoid NOT: it silently removes
relevant records.
Evidence: K005, K024, K031

### R5. Use both controlled vocabulary and free text
Where the database has subject headings (MeSH in PubMed), search them and also free-text words
in title and abstract: new records are not yet indexed, and indexing is imperfect. Explode
headings to include narrower terms; use subheadings only to focus deliberately.
Evidence: K002, K006, K026, K027

### R6. Know how the database rewrites your query
PubMed maps untagged words to MeSH automatically; putting a phrase in quotes turns this off and
loses narrower terms. Truncate with `*` for word endings. Check the database's own translation
(PubMed "Search Details") before trusting the hit count.
Evidence: K008, K009, K010, K011, K024

### R7. Adapt the query to each database
The same logic, rewritten for each platform's syntax and vocabulary (PubMed, Europe PMC,
OpenAlex, Crossref, YouTube, web search). Do not paste one string everywhere.
Evidence: K006, K018, K025

### R8. Test against known relevant papers, then refine
Before the full search, find a few papers you know belong (a gold set) through preliminary
searches or experts. Run the query; if it misses any gold-set paper, find out why and fix the
terms. Then review results and refine.
Evidence: K019, K022, K023

### R9. Follow citations from key papers
Add citation searching (references of, and papers citing, key papers) to database searches.
Evidence: K007, K023

### R10. Record the exact query so it can be repeated
Save every query exactly as run, per database, with limits and filters and the date. A search
that cannot be repeated cannot be checked.
Evidence: K012, K013, K014, K032

### R11. Every claim gets a counter-query
For each claim to be supported, also write a query for the opposite claim (counter-evidence R1),
built with the same concepts. Store support and counter queries together on the run.
Evidence: [HOUSE]

## Worked examples

- Question: "Does sending invoices immediately reduce late payment for freelancers?" Concepts:
  freelancers (freelance*, "self-employed", contractor*, gig worker*), invoicing (invoic*,
  "payment terms", billing). Outcome "late payment" is left out of the first query (R1).
  PubMed-style: `(freelance*[tiab] OR self-employed[tiab] OR "Self Employment"[MeSH]) AND
  (invoic*[tiab] OR billing[tiab] OR "payment terms"[tiab])` (R3, R4, R5).
- A query returns 3 hits and misses 2 of 4 gold-set papers: the papers say "independent
  contractors", so add that term and rerun (R8).

## Counter-examples

- `freelancer invoice late payment reduce` as one string in every database (R1, R4, R7).
- `... NOT employees` to cut noise, which also removes studies comparing freelancers with
  employees (R4).

## Disagreements

SPIDER is more specific, PICO more sensitive (K015). We default to PICO (R2) because missing
evidence is worse than extra screening; for qualitative Pain Point research a narrower search is
acceptable when the run records why.
