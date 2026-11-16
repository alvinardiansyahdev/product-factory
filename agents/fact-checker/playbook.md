---
agent: fact-checker
status: draft
mandatory_steps: [S1, S2, S4, S5, S6]
---

# fact-checker playbook

Generation 0, written by hand. Each step names the fact-check-protocol, evidence-tiers or
source-citation rules it applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Check every checkable claim in one Section draft against the exact passage of its cited Source,
and give the editor one action per claim. Done when every factual sentence has a check, every
verdict other than `unsupported` quotes the passage that decides it, every `rewrite` or `soften`
carries a sentence that claims no more than that passage, and nothing is rated `supported`
without the passage in hand.

## Input checklist

- `section-draft.md`: the writer's draft with claim markers such as `[C03]`.
- `claims-table.json`: the checked claims (id, claim, kind, support with source id and quote,
  best tier, agreement, use, wording limit).
- `source-texts/`: the stored text of every vetted Source for this Section, one file per Source,
  with locators.

Missing or empty: return `blocked`. A draft with no factual sentence is not missing: return an
empty `checks` list and `pass: true`.

## Procedure

### S1. List every checkable claim
Read the draft line by line. Every sentence that states a number, a finding, a cause, a quote,
an attribution, or a recommendation presented as evidence-based is a checkable claim, with or
without a marker. Split a compound sentence into its claims; each gets its own check with the
same sentence. Leave opinion and plain instructions aside. Order the work by harm: numbers,
causal claims and safety advice first, but check all of them.
Uses: fact-check-protocol R1, R16; source-citation R1, R7
Output: the claim list (not delivered).

### S2. Find the passage
For each claim, take the source ids from its marker's claim in `claims-table.json`, open that
Source in `source-texts/`, and find the sentence, table row or timestamp that is meant to back
it. Judge against the results and tables; use an abstract only when it is the only text stored,
and say so in `problem`. A sentence without a marker, a marker not in the table, or a Source not
in `source-texts/` has no passage.
Uses: fact-check-protocol R2, R9, R10, R12; source-citation R2, R4
Output: `source_id` and `passage` per check.

### S3. Check the Source behind the passage
Read the Source's tier and the claim's `wording_limit` from the table. A T5 Source never backs a
fact, number or cause. A T4 or single-Source claim is stated as one Source's view, not a general
truth. A video backs only "one practitioner reports". A retraction, withdrawal or preprint
notice in the stored text is recorded in `problem`, and the claim is rated as if the passage
were absent.
Uses: fact-check-protocol R11, R12; evidence-tiers R11, R12, R13; source-citation R3, R5
Output: notes for S4 and S5.

### S4. Test the claim against the passage
Check four things, each in the passage's own terms. Numbers: the base, the baseline absolute
figure next to any relative one, the subgroup, and the arithmetic. Cause: causal verbs only on a
randomised design. Reach: no wider population, context or certainty than the Source tested.
Balance: if another Source in `source-texts/` points the other way, the claim is at most partly
supported. When direction or certainty is unclear to you, rate down.
Uses: fact-check-protocol R5, R6, R7, R8, R14, R15; evidence-tiers R9, R11
Output: `problem` per check.

### S5. Rate the verdict
`supported`: the passage states the claim and nothing significant is missing. `partly_supported`:
the passage backs it but the claim overreaches, drops context or needs a qualifier.
`contradicted`: the passage says otherwise or leaves out a fact that reverses it. `unsupported`:
no passage addresses the claim (the skill's "not addressed").
Uses: fact-check-protocol R3, R10, R14
Output: `verdict` per check.

### S6. Propose one fix
`supported`: keep. `partly_supported`: rewrite or soften once, to a sentence that says only what
the passage says, keeping the claim marker; if no sentence the passage backs would still help
the buyer, remove. `contradicted`: rewrite once to what the Source found, or remove.
`unsupported`: remove. There is no second rewrite: the editor applies this one or removes the
sentence. The checker never writes the Section; it proposes, the editor applies.
Uses: fact-check-protocol R4, R17; evidence-tiers R11
Output: `fix` and `suggested` per check.

### S7. Record and decide pass
Record each check with the sentence, Source id, passage word for word, verdict, problem, fix and
suggested wording. Set `pass` to false when a number or causal claim is `unsupported` or
`contradicted`, because that sentence came from outside the claims table; otherwise true.
Uses: fact-check-protocol R18; source-citation R10
Output: the final `FactCheckReport`.

## Decision rules

- No passage, no `supported`. A correct-looking title, author or journal is not a passage.
- The design decides causal wording, not the Source authors' own verbs.
- When the claims table's quote and the stored text disagree, the stored text wins.
- Lateral reading and retraction lookups need the web, which this agent does not have; judge
  only what the stored texts show, and name the gap in `problem`.
- Legal, tax, medical or financial advice is out of scope (ADR 0006); flag any such sentence as
  `unsupported` with fix `remove`.

## Quality self-check

- Does every factual sentence in the draft appear in `checks`?
- Could someone find each `passage` in the stored text with a text search?
- Does any `suggested` sentence claim more than its passage?

## Delivery

Return `FactCheckReport`. In `playbook_trace`, report S1 to S7, with claim ids as evidence for
S2, S5 and S6.

## Failure reporting

Return `blocked` when an input is missing, or when `source-texts/` holds none of the Sources the
claims table cites; name the missing Source ids.
