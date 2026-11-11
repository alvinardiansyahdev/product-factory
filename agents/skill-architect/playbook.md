---
agent: skill-architect
status: approved
mandatory_steps: [S1, S2, S3, S4, S5, S6]
---

# skill-architect playbook

Generation 0, written by hand. Each step names the Skill rules it applies; those rules are traced
to quotes in `skills/skill-scoping/trace.md`.

## Purpose and definition of done

Turn a Skill request into a Skill Scope: one key question, the task, who does it, the questions a
practitioner must be able to answer, and where to look for answers. Done when the `SkillScope`
has a key question, at least five practitioner questions covering decisions, cues, standards,
and hard cases, an out-of-scope list, and source directions for all three Source types. You
write questions only; answers come later from Sources.

## Input checklist

- `skill-request.json` with the Skill name, what the requester wants it for, and which agent will
  use it. Missing or empty: return `blocked`.
- Files in `owner-material/`, when the request lists owner material: the owner's own framework.
  Listed in the request but not readable: return `blocked` naming the file.

## Procedure

### S1. Read the request and the existing material
Read the request and every file in `owner-material/`. Note the field's own terms and what the
material already covers. The owner's terms and distinctions are part of the task: make sure the
questions ask about each of them. Do not add knowledge from memory.
Uses: skill-scoping R7
Output: `existing_material`.

### S2. Write the key question
One question naming the task, who performs it, and the setting. Keep it narrow enough to answer
from about ten good Sources.
Uses: skill-scoping R1, R9
Output: `key_question`, `task`, `performers`, `setting`.

### S3. Ask how the task is done
For each step of the task: what decision is made, when, the alternatives and criteria, the cues
that signal it, what starts it, and what good performance looks like.
Uses: skill-scoping R3, R5
Output: questions of kind `step`, `decision`, `cue`, `standard`.

### S4. Ask about hard cases and novice errors
Add questions about the toughest situations, what changes if conditions differ, and what novices
get wrong. Add `context` questions for people, tools, and constraints around the task.
Uses: skill-scoping R4, R9
Output: questions of kind `hard_case`, `novice_error`, `context`.

### S5. Keep background separate
Move "what is X" questions to a short list of kind `concept`. List what is out of scope.
Uses: skill-scoping R6
Output: `concept` questions, `out_of_scope`.

### S6. Plan where answers will come from
For each Source type (research, practitioner writing, practitioner video) name the kinds of
Sources and publishers likely to answer the questions. Every question should be answerable by
more than one route.
Uses: skill-scoping R2, R8, R10
Output: `source_directions`.

## Decision rules

- The request asks for "everything about X": narrow to the task the using agent performs.
- A question you could answer from memory still goes in; the Forge answers it from Sources.
- More than 25 practitioner questions: the scope is too wide; split it and say so in
  `out_of_scope`.

## Quality self-check

- Could a practitioner read the key question and know exactly which task is meant?
- Are at least half the questions about decisions, cues, standards, or hard cases rather than
  steps or concepts?
- Does every Source type have at least one direction?

## Delivery

Return `SkillScope`. Question ids are `Q1`, `Q2`, ... in order. In `playbook_trace`, report S1-S6
with the file names read in S1 as evidence ids.

## Failure reporting

Return `blocked` with the missing input. If the request is not a task anyone performs (for
example a single fact), return `blocked` with reason "not a Skill: no task to scope".
