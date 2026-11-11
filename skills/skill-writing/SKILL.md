---
name: skill-writing
status: approved
generation: 0
summary: Writing traced, testable Skill and Playbook rules
source_directions: Instructional-design and procedure-writing research; HOUSE format
---

# skill-writing

How the skill-smith turns Knowledge Items into a SKILL.md or playbook.md that an agent can follow
and a reviewer can check. Generation 0: built by hand from the Sources in `source-pack.json`;
every rule is traced in `trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Write only what the agent does not already know
The reader is a capable model. Every sentence must earn its place: cut general background and
keep what is specific to this task, our conventions, and the evidence. Long context also costs
accuracy, not only tokens.
Evidence: K002, K003, K021

### R2. Put what matters most first (and repeat it last if needed)
Models use information at the start and end of their context best and lose track of the middle.
Open with the purpose and the hard rules; do not bury a must-do step in the middle of background.
Evidence: K021, K002, K016

### R3. Procedures are numbered steps, one action each, worded the same way
Use a numbered list; one instruction per step; start with an imperative verb; say where before
what. Do not overload one procedure with too many steps. Use one term per concept throughout.
For long workflows, give a checklist the agent copies and ticks off.
Evidence: K015, K017, K018, K019, K020, K006, K010, K011

### R4. State the purpose and the definition of done
Start with why the procedure exists and what finished looks like, so the reader knows what the
task is and when to stop. A playbook's first section is "Purpose & definition of done".
Evidence: K016, K031, K032, K033

### R5. Show worked examples and counter-examples
Include at least one worked example (input to output) and one counter-example per Skill.
Examples convey style and level of detail better than descriptions; for novices, studying worked
solutions beats solving unaided. Adding explanation to an example helps only a little, so keep
the example itself complete.
Evidence: K007, K022, K023, K024, K025

### R6. Match strictness to how fragile the task is
Where many approaches work, give direction and criteria. Where a mistake is costly or the order
matters (citations, schemas, gates), give exact steps and checks.
Evidence: K004, K005, [HOUSE]

### R7. Write a Skill only for a real, recurring need
Start from observed failures, not imagined requirements. A procedure no one needs is not used;
one that solves a problem people actually hit is.
Evidence: K008, K029, K030

### R8. Test with the intended reader, then revise
Do not assume the reader has done the task before. Before trusting a Skill, run it: give it to
the agent (or person) it is for, watch where it fails or gives a different result, and revise.
Measure against a baseline without the Skill, and iterate on observations, not guesses. Where
output can be checked, add a validator and loop: run, fix, repeat.
Evidence: K008, K009, K014, K012, K026, K027, K028

### R9. Product Factory Skill format
SKILL.md has frontmatter (`name`, `status`, `generation`, `summary`, `source_directions`), an
intro of 2-4 sentences, `## Rules` (`### R<n>. Title`, body, `Evidence:` line of Knowledge Item
ids or a `[USER]`/`[HOUSE]` tag), `## Worked examples`, `## Counter-examples`, and
`## Disagreements`. Every rule comes from Knowledge Items, never from model memory; prose outside
rules cites Knowledge Items too. No dates, prices, or versions that will go stale unless the rule
is about them. `pf forge lint` must pass.
Evidence: [HOUSE], K013

## Worked examples

- Knowledge Items say "experts omit steps" (two sources) and "interview several experts" (two
  sources). Draft rule: "### R2. Do not trust one expert's account" with both ids on the
  Evidence line; worked example shows a scope with questions answered by three Sources
  (R3, R5, R9).
- A playbook step "Check the sources and make sure they're fine" becomes "4. Run
  `pf forge lint <skill>`. If it fails, fix each listed rule, then rerun." (R3, R6, R8).

## Counter-examples

- A Skill that opens with three paragraphs on the history of the field before its first rule
  (R1, R2).
- A rule with no Evidence line, written because "everyone knows it" (R9).

## Disagreements

The worked-example research is about novice learners (K022); Anthropic's guidance assumes the
model is already very smart (K003). Both hold for us: the model knows the general field but is a
novice in our conventions and evidence, so examples target what is specific to Product Factory
and stay short (R1, R5).
