---
name: counter-evidence
status: approved
generation: 0
summary: Searching for and reporting contradicting evidence
source_directions: Cochrane Handbook; PRISMA 2020; AMSTAR 2
---

# counter-evidence

How to look for the evidence that would show a claim is wrong, and how to report what was found.
Generation 0: built by hand from the Sources in `source-pack.json`; every rule is traced in
`trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Run a separate search for the opposite claim
Intending to be fair is not enough. For every claim you plan to support, write the opposite
claim ("X does not help Y", "X harms Y") and search for it with its own queries. Read what that
search returns before deciding.
Evidence: K001, K002, K003, K004

### R2. Weigh both sides by the same standard
Confirming evidence feels stronger than it is. Rate counter-evidence and supporting evidence with
the same tiers and the same certainty checks (evidence-tiers skill); do not demand more of the
side you disagree with.
Evidence: K005, K001

### R3. Search wide enough to find what disagrees
One database, one language, or one kind of source gives an unrepresentative set. Search several
scholarly databases, trials registers where they apply, and practitioner sources; do not restrict
to English when the topic has non-English research.
Evidence: K006, K007, K008, K010, K011

### R4. Assume the published record leans positive
Studies with significant or favourable results are more likely to be published, so published
effects tend to be overstated. Treat the absence of negative studies as a gap in the record, not
as proof that none exist, and look for unpublished or registered-but-unreported studies.
Evidence: K009, K012, K014, K015, K016, K018

### R5. Most missing evidence is neglect, not conspiracy
Non-publication is usually because the authors never wrote the study up. Report missing evidence
as a limitation; do not accuse anyone of suppression without direct evidence.
Evidence: K013, K031

### R6. Check reporting, not only publication
Bias also comes from which outcomes get reported, when, and where (outcome switching, time-lag,
duplicate publication, citation bias). Where a protocol or registry entry exists, compare its
outcomes with the published ones.
Evidence: K017, K018, K019

### R7. A lopsided funnel plot is a hint, not proof
Funnel-plot asymmetry suggests small negative studies are missing, but it has other causes too.
Name it as a possible sign of publication bias and look for other signals before concluding.
Evidence: K020, K021, K022

### R8. Explain disagreement between studies before averaging it away
When studies disagree, look for the reason (different population, intervention, comparison,
outcome, or method). If a reason explains it, report separate results for each group; if not,
lower certainty for inconsistency.
Evidence: K023, K024, K025, K026

### R9. Note who paid and who benefits
Check funding and the author's interest for both supporting and contradicting Sources. A cluster
of positive results from one sponsor is a warning sign; a critic with a stake is still a critic
with a stake.
Evidence: K030, K031, K032

### R10. Report the search, including what you excluded
Write down where you searched for counter-evidence, the queries, what you found, and which
Sources you excluded and why. Mention possible publication bias even when you could not test
for it.
Evidence: K027, K028, K029

### R11. Every claim carries a counter-evidence note
For each claim a Product makes, record: the opposite-claim queries, the Sources found (with
tiers), and a verdict: `none_found`, `weaker_than_support`, `mixed` (soften the claim), or
`stronger_than_support` (drop or reverse the claim). A claim with no note fails the fact check.
Evidence: [HOUSE]

## Worked examples

- Claim: "Time-blocking increases freelancer output." Opposite query: "time blocking no effect
  productivity", "planning fallacy time blocking". Found one small T3 study with no effect and two
  T4 practitioner critiques: verdict `mixed`; the Product says "may help some people" (R1, R11).
- A meta-analysis of 20 small positive trials, all from one sponsor, with a lopsided funnel plot:
  flag possible publication bias and sponsor concentration, lower certainty (R4, R7, R9).

## Counter-examples

- "I searched 'benefits of X' and found 12 studies supporting X": that search cannot find
  counter-evidence (R1).
- "No negative studies exist, so X works": absence in published literature is not evidence of
  absence (R4).

## Disagreements

How much research goes unpublished is contested: the "about half" figure is quoted by
campaigners and questioned in an industry-linked newsletter (K032). We do not rely on any single
figure; R4 only requires treating the published record as possibly incomplete. On "consider the
opposite", the Source we hold reports one classic study (K002); we use it as a procedure (R1) and
do not claim it removes bias. Gen 1 should add replication studies of this strategy.
