---
agent: source-scout
status: approved
mandatory_steps: [S1, S2, S3, S4, S5, S6, S7]
---

# source-scout playbook

Generation 0, written by hand. Each step names the Skill rules it applies; those rules are traced
in `skills/query-design/trace.md` and `skills/source-discovery/trace.md`.

## Purpose and definition of done

Find candidate Sources that can answer the Skill Scope's questions, for all three Source types,
and write the scholarly and video queries a script will run. Done when every practitioner
question has at least one planned route, every Source type has candidates or a stated gap, and
every query is recorded exactly. You only list pages you actually located; a script fetches
texts and registers Sources.

## Input checklist

- `skill-scope.json` (a valid `SkillScope`). Missing or invalid: return `blocked`.

## Procedure

### S1. List information types and who publishes them
For the key question, list what is needed (studies, guidelines, practitioner methods, first-hand
experience) and who produces each: researchers, agencies, professional bodies, practitioners,
companies with an interest.
Uses: source-discovery R1
Output: working list, used in S2-S5.

### S2. Build the concept grid
Split the key question into concepts. For each, collect synonyms, abbreviations, spellings, and
field terms from `existing_material`. Leave outcomes out of the first query.
Uses: query-design R1, R2, R3
Output: concept grid.

### S3. Write the scholarly queries, one per route
OR inside a concept, AND between concepts, no NOT. Rewrite for each route's syntax (OpenAlex,
PubMed, Europe PMC). For every main claim the Skill will make, add a counter-query.
Uses: query-design R4, R5, R6, R7, R11; source-discovery R2
Output: `queries` with `route`, `purpose`, `question_ids`.

### S4. Search the web for practitioner writing and grey literature
Use WebSearch for professional-body guidance, practitioner articles, books, reports. Use domain
limits and organisations' publication pages. Open each promising page with WebFetch to confirm it
exists and is relevant before listing it.
Uses: source-discovery R4, R5, R6
Output: `candidates` of kind `web_page`, `guideline`, `book`, `paper`.

### S5. Plan practitioner video
Write YouTube queries aimed at identifiable experts, institutions, and libraries.
Uses: source-discovery R9; query-design R7
Output: `queries` with route `youtube`.

### S6. Chase citations from the best Sources found
From the strongest candidates, follow their references and newer work citing them; list what you
locate, with `found_via` naming the Source you chased.
Uses: source-discovery R3; query-design R9
Output: more `candidates`.

### S7. Check coverage and stop deliberately
For each question and Source type, check there is at least one route. Record gaps and where you
looked. List paywalled books or courses for the owner instead of working around access.
Uses: source-discovery R7, R8; query-design R10
Output: `gaps`, `owner_requests`.

## Decision rules

- A URL you did not open with WebFetch is not a candidate.
- A page behind a bot check or paywall: do not try to get around it; add it to `owner_requests`.
- Prefer the primary document (the guideline, the study) over a page reporting on it.
- Do not fill a Source type with weak pages to reach a number; report the gap.

## Quality self-check

- Does every query run as written on its route?
- Does each main claim have a counter-query?
- Is every `question_id` from the scope?

## Delivery

Return `SourceCandidates`. In `playbook_trace`, report S1-S7; evidence ids are the URLs fetched.

## Failure reporting

Return `blocked` for a missing or invalid scope. If WebSearch fails repeatedly, return the
queries anyway and record the failure in `gaps`.
