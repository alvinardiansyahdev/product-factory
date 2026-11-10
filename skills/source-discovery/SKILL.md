---
name: source-discovery
status: approved
generation: 0
summary: Finding Sources of every needed type, including practitioner material
source_directions: Information-retrieval and systematic-search methods;
  practitioner discovery practice
---

# source-discovery

Where to look, beyond one database search, so a Source Pack covers research, practitioner
writing, and practitioner video. Writing the queries is the query-design skill; judging what is
found is source-vetting. Generation 0: built by hand from the Sources in `source-pack.json`;
every rule is traced in `trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Decide what kinds of information you need and who would publish them
Before searching, list the information types the question needs (studies, data, guidelines,
practitioner methods, first-hand experience) and who produces each: researchers, agencies,
professional bodies, companies, practitioners. Include parties with a vested interest.
Evidence: K016, K017, K027, K028

### R2. Never rely on one database
Search several scholarly sources; one database is not enough and no single one covers
everything. Google Scholar is the largest but its contents and size are opaque, so use it
alongside indexed databases (OpenAlex, PubMed, Europe PMC, Crossref).
Evidence: K009, K012, K013

### R3. Database searches find only part of the evidence; chase citations
For broad or complex topics, most relevant Sources were found by following references
(snowballing), not by the planned database searches. From each key Source, go backward
(its references) and forward (newer work that cites it). Backward chaining drifts to older
work, so forward chaining is how you reach current Sources; very recent papers may have no
citations yet.
Evidence: K001, K002, K005, K007, K019, K020, K021

### R4. Search grey literature
Look for reports, theses, conference abstracts, government documents, practice guidelines,
working papers, and white papers. Grey literature fills gaps, carries recent results and data,
and helps counter publication bias.
Evidence: K006, K015, K022, K024

### R5. Use several complementary grey-literature routes
Combine specialised databases, targeted web searches (domain limits like `site:gov`,
`site:ac.uk`), the publications pages of the organisations from R1, and direct contact with
experts. Each route finds Sources the others miss.
Evidence: K010, K025, K026, K024

### R6. Ask people and browse; record it as a method
Recommendations from experts and informed browsing are efficient routes to Sources; database
searching can be slow per useful hit. Asking does not always work. Record each Source's route in
`found_via` so the search stays explainable.
Evidence: K003, K004, K008, K026

### R7. Grey and practitioner Sources need extra vetting
They often skip peer review, vary in quality, and are less systematic to find and may vanish.
Vet each (source-vetting skill) and store the text when found.
Evidence: K011, K014, K023

### R8. Stop deliberately, not at the first page of results
There is no single complete method; decide in advance what coverage is enough (the sourcing
bar, the number of Sources per type) and stop when new routes stop yielding new relevant
Sources, recording why.
Evidence: K018, K003

### R9. Cover all three Source types for every Skill and Product
Each Source Pack needs research, practitioner writing (articles, books, PDFs the owner
uploads), and practitioner video (YouTube transcripts via `pf sources youtube` and
`transcript`). For practitioner video, prefer channels of identifiable experts, institutions,
and libraries; record channel and views for the vetter. Ask the owner for paywalled books or
courses instead of working around access controls.
Evidence: [HOUSE]

## Worked examples

- Topic "freelancer late payment": scholarly search finds 6 papers; forward citations from the
  best one add 4; a `site:gov.uk` search finds the government's late-payment report; the
  Freelancers Union publications page has two surveys (vested interest noted); YouTube finds an
  accountant's channel with practical invoicing advice (R1, R3, R5, R9).

## Counter-examples

- One OpenAlex query, top 10 results, done (R2, R3, R8).
- A Source Pack of 12 papers and no practitioner material (R9).

## Disagreements

Cochrane notes that asking researchers for unpublished studies has not always been fruitful
(K008), while the audit of a complex review found personal knowledge and contacts yielded a
quarter of its Sources (K001). We treat asking as a cheap complementary route (R6), not a
replacement for searching.
