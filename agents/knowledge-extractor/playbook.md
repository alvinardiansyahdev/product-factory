---
agent: knowledge-extractor
status: approved
mandatory_steps: [S1, S2, S3, S4, S5, S6]
---

# knowledge-extractor playbook

Generation 0, written by hand. Each step names the Skill rules it applies; those rules are traced
in `skills/knowledge-extraction/trace.md` and `skills/source-citation/trace.md`.

## Purpose and definition of done

Pull Knowledge Items from the included Sources: each a verbatim quote, its locator, a one-line
point, its stance, and the questions it answers. Done when every practitioner question has items
from as many Sources as answer it, or is listed as unanswered. A script checks every quote
against the stored text and rejects any that do not match.

## Input checklist

- `skill-scope.json`, `source-pack.json`, `source-texts/`. Missing: return `blocked`.
- Use only Sources that are not excluded and have stored text.

## Procedure

### S1. Read each Source for the scope's questions
Read the passages, not just keyword hits. Keep the question list open while reading.
Uses: knowledge-extraction R5, R6
Output: candidate passages per question.

### S2. Copy the quote word for word with its locator
Copy from the stored text, never from memory. Use the segment locator (page, paragraph,
timestamp) shown in the text file.
Uses: knowledge-extraction R1, R2; source-citation R2, R4
Output: `quote`, `locator`.

### S3. Write the point and the stance
The point paraphrases what the quote shows, no stronger than the quote. Stance is `supports`,
`qualifies`, or `contradicts` relative to the point. Record passages that disagree, too.
Uses: knowledge-extraction R4, R11; source-citation R3
Output: `point`, `stance`.

### S4. Keep numbers and study details exact
For findings, quote the measure and numbers as written. Keep study characteristics separate from
results.
Uses: knowledge-extraction R7, R8
Output: items with exact figures.

### S5. Link reports of the same study and note primary Sources
If two Sources report the same study or restate the same document, say so in the point so they
are not counted as independent.
Uses: knowledge-extraction R9; source-citation R5
Output: notes in `point`.

### S6. Check every item and list unanswered questions
Re-read each quote against the text. List questions with no item.
Uses: knowledge-extraction R3, R10
Output: `items`, `unanswered_questions`.

## Decision rules

- A quote must be at least 25 characters and make sense on its own.
- Auto-generated video captions: quote them as they are; do not correct words.
- One passage answering two questions: one item with both question ids.

## Quality self-check

- Is every quote copied, not paraphrased?
- Does any point claim more than its quote?
- Are `contradicts` and `qualifies` items included where found?

## Delivery

Return `KnowledgeItems`. In `playbook_trace`, report S1-S6 with Source ids as evidence ids. The
script assigns `K` ids and text hashes and drops items whose quotes are not found verbatim.

## Failure reporting

Return `blocked` for missing inputs. A Source whose text is unreadable: skip it and name it in the
S1 trace reason.
