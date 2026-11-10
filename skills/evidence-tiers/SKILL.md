---
name: evidence-tiers
status: approved
generation: 0
summary: Classifying Sources T1-T5 and judging certainty
source_directions: OCEBM Levels of Evidence 2011; GRADE handbook
---

# evidence-tiers

How to judge how strong a Source is as evidence, and how sure a body of evidence lets us be.
Generation 0: built by hand from the Sources in `source-pack.json`; every rule is traced in
`trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Rank by study design first
Order designs from strongest to weakest: systematic reviews and meta-analyses, then randomised
controlled trials, then observational studies (cohort, case-control), then case series, expert
opinion, and anecdotes. This order is where a judgement starts, not where it ends (R4, R9).
Evidence: K013, K016, K018, K033

### R2. A review is systematic only if it shows its method
Count a review as systematic only when it says it is one and reports a systematic search for all
relevant studies. A review that collects papers without a stated method is a literature review:
expert synthesis, not a systematic review.
Evidence: K032, K036

### R3. Randomisation is why trials outrank observational studies
Randomisation spreads known and unknown factors evenly between groups, so a difference in outcome
can be put down to the intervention. Observational findings can be produced by those factors
instead (healthier people choosing the exposure). When an observational result and a trial
disagree on cause and effect, prefer the trial.
Evidence: K012, K019, K020, K031

### R4. Treat the design rank as a starting point, then rate down
After placing evidence by design, check five problems: risk of bias, inconsistency between
studies, indirectness, imprecision, and publication bias. Lower the certainty by one level for
each serious problem, up to three levels. Randomised evidence with severe problems can end at very
low certainty.
Evidence: K003, K009, K010, K011, K027

### R5. Rate down before you rate up, and rate up rarely
Consider raising certainty (large effect, dose-response, confounding that would work against the
finding) only for non-randomised evidence, only after the rate-down checks, and almost never when
a serious limitation is present.
Evidence: K004, K009

### R6. Judge the body of evidence for one outcome, not one study
Certainty belongs to the set of studies that answer one question about one outcome. Assess each
study, then rate the body of evidence; indirectness and the other problems are judged at both
levels.
Evidence: K007, K028, K030

### R7. Say only as much as the certainty allows
High certainty: the true effect is close to the estimate ("X reduces Y"). Very low certainty: the
true effect may be very different ("X may reduce Y, but the evidence is very uncertain"). Moderate
and low sit between. State certainty as how confident we are that the result is true.
Evidence: K005, K006, K026, K029

### R8. Do not trust a meta-analysis by its label
Before relying on a systematic review or meta-analysis, check what it pooled: low-quality studies,
incomparable studies, heterogeneity it could not explain, and publication bias toward positive
results. A review is a lens on its included studies and is only as good as they are.
Evidence: K015, K021, K023

### R9. The hierarchy is not absolute
Design alone does not tell you the risk of bias. A well-conducted observational study can be more
convincing than a poorly conducted trial; judge the study in front of you.
Evidence: K011, K014, K025

### R10. Expert opinion and anecdotes give context, not proof
An expert's experience, a personal story, or an opinion piece without analysis is the weakest
evidence, however trustworthy the person. Use it to explain or to raise a question; do not let it
carry a claim that studies could answer.
Evidence: K017, K018, K034, K035

### R11. For rare harms, observational evidence may be the best there is
Trials are often too small or short to show rare or late harms. For safety questions, use
observational and real-world evidence as the best available, while still rating it as
observational evidence.
Evidence: K002, K024

### R12. Map the judgement onto Product Factory's tiers
T1: official guideline, systematic review, or meta-analysis (R2, R8 met). T2: randomised
controlled trial. T3: observational or other primary research. T4: expert opinion, narrative
review, case report, editorial, book, practitioner explainer. T5: community content (forum posts,
comments, unvetted pages). T5 may support Pain Points and buyer language, never a factual claim
in a Product.
Evidence: [HOUSE]

### R13. A guessed tier is not a known tier
A tier set by the heuristic classifier (`tier.by = "heuristic"`) cannot back a claim until the
source-vetter or the owner confirms it after reading the Source. Record the reason with every
tier decision.
Evidence: [HOUSE]

## Worked examples

- A paper titled "...: a systematic review and meta-analysis" that reports its search and
  pooled 14 trials with unexplained heterogeneity: T1 by design (R1, R2); certainty rated down
  for inconsistency (R4, R8).
- A cohort study of 200,000 freelancers: T3 (R1). It cannot by itself show that a behaviour
  causes an outcome when a trial says otherwise (R3).
- A YouTube video by a well-known business coach: T4 if the vetter identifies real expertise,
  otherwise T5 (R10, R12).

## Counter-examples

- "Several experts recommend it, so it is proven": expert agreement is still T4 (R10).
- "It is a meta-analysis, so it is T1 and high certainty": tier is T1, certainty still depends on
  what was pooled (R4, R8).

## Disagreements

Murad et al. remove systematic reviews from the top of the pyramid and treat them as a lens
(K015); the GRADE handbook and most explainers keep them at the top (K016, K018). We keep reviews
at T1 for classification and apply the lens view when rating certainty (R8). For safety in the
post-marketing setting, a 2025 review argues against any rigid hierarchy (K024); we keep the
hierarchy for tiers and follow R11 for harms.
