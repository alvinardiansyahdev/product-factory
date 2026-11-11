---
name: skill-auditing
status: approved
generation: 0
summary: Auditing a Skill draft for traceability and cherry-picking
source_directions: Systematic-review appraisal (AMSTAR 2); fact-checking methods
---

# skill-auditing

How the skill-auditor checks a SKILL.md or playbook.md draft before the owner sees it: is every
rule traced to quotes that really support it, is anything cherry-picked or overstated, and was
the process sound. Generation 0: built by hand from the Sources in `source-pack.json`; every rule
is traced in `trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Understand the draft before judging it
First state, in a sentence each, what the Skill is for, its scope, and what each rule claims.
Check the underlying assumption of a rule, not only the quotes: true facts can support a
misleading rule.
Evidence: K035, K020

### R2. Check every rule against its quotes, in context
For each rule, open each cited Knowledge Item and read the passage around the quote in the
stored Source text. Confirm the Source actually says it, in that context and with that scope.
Quotes lifted from a sentence whose next lines say the opposite, misattributed, or invented
items are critical flaws.
Evidence: K016, K017, K024, K028, K031, K037, K038

### R3. Look for cherry-picking
Ask what was left out. Are Knowledge Items with stance `contradicts` or `qualifies` reflected in
the rule or in Disagreements? Is an unusual case presented as typical? Is one outcome stressed
while others are ignored? Did the evidence come from a wide range of Sources or a convenient few?
Conflicting findings must be explained, not dropped.
Evidence: K013, K021, K039, K009, K019

### R4. Check the rule is no stronger than its evidence
Compare each rule's wording with the strength and limits of its Sources: tier, study design,
risk of bias, how old the evidence is, missing context. "Always" from one practitioner opinion is
spin. Spin was found in over a third of published systematic reviews; expect it in drafts too.
Evidence: K008, K013, K014, K036, K026, K029

### R5. Check the process, not only the text
Was a scope set before searching? Are excluded Sources listed with reasons? Was the work checked
by someone other than its author? Missing records count as not done.
Evidence: K005, K006, K007, K015, K032

### R6. Key rules need independent Sources
A rule needs at least two independent, identifiable Sources (not one Source quoted twice, not two
pages restating the same original). Flag rules that rest on one voice.
Evidence: K030, K021

### R7. Check interests and recency of the Sources behind each rule
Note Sources with a commercial interest in the rule, and evidence that is old or superseded.
Evidence: K010, K029

### R8. Judge by critical flaws, not a score
Answer each check yes, partial yes, or no. Do not add up a score: one critical flaw (untraced
rule, quote not verbatim, T5 backing, contradicting evidence hidden) means the draft cannot be
relied on until fixed; several mean reject. A flaw can be cleared if new information shows the
first judgement was wrong.
Evidence: K001, K002, K003, K004, K011, K012, K033

### R9. Same standard every time, by someone who did not write it
Apply the same checks whatever the Skill and whoever drafted it. The auditor is never the agent
that wrote the draft. When a later check finds an error, record the correction and why.
Evidence: K022, K023, K025, K027

### R10. The SkillAudit output
A SkillAudit lists, per rule: verdict (`traced`, `unsupported`, `overstated`, `cherry_picked`,
`misquoted`) with the Knowledge Item ids and a one-line reason; the critical flaws; non-critical
weaknesses; and an overall verdict `pass`, `revise`, or `reject`. `pf forge lint` and `verify`
must pass before an audit starts; the audit judges meaning, which lint cannot.
Evidence: [HOUSE]

## Worked examples

- Rule "Experts omit 70% of steps in every field" cites two Knowledge Items. Both quotes are
  verbatim, but the Sources measured surgery. Verdict `overstated` (R4); fix: say where it was
  measured and use it as a reason, not a number.
- A rule cites two supporting Knowledge Items; a third item in the same pack, stance
  `contradicts`, is not mentioned in the rule or Disagreements. Verdict `cherry_picked`, critical flaw (R3, R8).

## Counter-examples

- "18 of 20 rules traced, score 90%, pass": scoring hides the two untraced rules (R8).
- The skill-smith audits its own draft (R9).

## Disagreements

AMSTAR 2 says it should not produce an overall score (K002), while our lint counts Sources and
quotes. Both stand: the lint counts are a floor that must pass first; the audit verdict comes from
critical flaws, never from a count (R8, R10).
