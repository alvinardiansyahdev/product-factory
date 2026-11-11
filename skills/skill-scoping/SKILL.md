---
name: skill-scoping
status: approved
generation: 0
summary: Turning a Skill request into the questions a practitioner must answer
source_directions: Knowledge-elicitation and cognitive task analysis literature
---

# skill-scoping

How the skill-architect turns a request ("we need a pricing skill") into a Skill Scope: one key
question, the task it covers, and the questions a practitioner must be able to answer, which
then drive source discovery. Methods come from cognitive task analysis (CTA). Generation 0:
built by hand from the Sources in `source-pack.json`; every rule is traced in `trace.md`. Flow S
rebuilds it as generation 1.

## Rules

### R1. Frame one focused key question
Write a single key question naming the task, who performs it, and the setting. Keep it simple and
limited; everything else in the scope follows from it.
Evidence: K001, K002, K009

### R2. Do not trust any one expert's description of how they work
Experts leave out most of their decisions (often cited as about 70%) because practised
knowledge becomes automatic and unconscious; they describe what is visible and may supply
plausible steps they do not actually use. Scope questions so that several Sources must answer
them.
Evidence: K003, K017, K018, K020, K027

### R3. Ask for decisions, cues, and standards, not only steps
For each step of the task, the scope asks: what decision is made, when, what the alternatives
and criteria are, what cues signal it, what conditions start it, what tools it needs, and what
counts as good performance (time, accuracy).
Evidence: K010, K014, K019, K021, K022, K023

### R4. Include the hard cases and what-ifs
Add questions about the toughest situations practitioners face, what they would do if things
were different, and what a novice would get wrong. Expertise shows in the difficult cases.
Evidence: K011, K012, K015, K016

### R5. Capture the patterns experts recognise
Experts size up situations by matching patterns built from experience. Ask what signals
practitioners use to recognise each kind of situation; these cues are teachable.
Evidence: K030, K013

### R6. Separate the "how" from the "what"
Experts explaining a skill drift into background facts (declarative) instead of the procedure.
Keep the scope's questions about doing the task; list needed concepts separately and briefly.
Evidence: K022, K018

### R7. Read what exists before scoping the questions
Start with background preparation: existing guides, manuals, and an overview of the literature,
so the questions use the field's terms and target real gaps.
Evidence: K009, K005

### R8. Plan several methods and Sources per question
No single method or expert is enough: plan at least two routes (research, practitioner
writing, practitioner video, observation of examples) and multiple practitioners.
Evidence: K004, K028, K005

### R9. Keep the context in scope
Do not zoom in only on one person's thinking: include the setting, other people involved, tools,
and constraints (time pressure, uncertainty) that shape the task.
Evidence: K029, K007, K008

### R10. The Skill Scope output
A Skill Scope lists: the key question; the task and who does it; the practitioner questions
(steps, decisions, cues, standards, hard cases, common novice errors); what is out of scope;
and source directions per type. The skill-architect writes questions, never answers: answers come
only from Sources in Flow S.
Evidence: [HOUSE]

## Worked examples

- Request: "a skill for pricing a digital product." Key question: "How does a solo creator set
  the launch price of a first eBook for a specific buyer?" Practitioner questions include: which
  inputs they check first (competitor prices, buyer budget signals), the decision between
  launch discount and full price, cues that a price is too low, and what novices get wrong
  (R1, R3, R4).

## Counter-examples

- "Write everything about pricing": no key question, no task (R1).
- A scope whose questions are only definitions ("what is value-based pricing?") (R6).

## Disagreements

The 70% omission figure is widely quoted (K003) but measured mostly in surgery and
procedural tasks; we use it as a reason to require multiple Sources (R2), not as a precise
number for other domains.
