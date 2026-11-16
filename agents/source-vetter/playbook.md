---
agent: source-vetter
status: approved
mandatory_steps: [S1, S2, S3, S4, S5, S6, S7]
---

# source-vetter playbook

Generation 0, written by hand. Each step names the Skill rules it applies; those rules are traced
in `skills/source-vetting/trace.md` and `skills/evidence-tiers/trace.md`.

## Purpose and definition of done

Decide for every registered Source whether it goes into the Source Pack, at which Evidence Tier,
and why. Done when every non-excluded Source in `source-pack.json` has a decision with who is
behind it, a lateral check, conflicts, recency, tier, and reason, and the coverage gaps are
listed.

## Input checklist

- `skill-scope.json`, `source-pack.json` (registry with ids, metadata, script tiers), and
  `source-texts/` (stored texts). Missing: return `blocked`. In Flow C, `skill-scope.json` is
  the Section's research brief: judge relevance against its questions.
- A Source without stored text can still be judged, but say so in `reason`; it cannot back a
  rule until text exists.

## Procedure

### S1. Check relevance to the scope
Exclude Sources that answer none of the scope's questions, with a one-line reason.
Uses: source-vetting R9
Output: early `exclude` decisions.

### S2. Find who is behind each Source and their expertise
Use the text, metadata, and venue. Name the author or organisation, their expertise on this
topic, and what they want (sell, inform, advocate).
Uses: source-vetting R3, R5, R2
Output: `who`.

### S3. Read laterally
Use what other Sources in the pack, or the metadata (venue, citations, channel), say about this
one. Do not judge by design or polish.
Uses: source-vetting R1, R10, R7
Output: `lateral_check`.

### S4. Check interests, funding, and recency
Note funding and commercial interest in the claims. Check for retraction, a newer edition, or a
superseding guideline.
Uses: source-vetting R4, R8
Output: `conflicts`, `recency`.

### S5. Assign the Evidence Tier
Start from study design; rate down for bias, imprecision, indirectness; rate up rarely. Expert
and practitioner material is T4; anonymous or unverifiable community material is T5. A tier the
script guessed from metadata is confirmed or corrected here.
Uses: evidence-tiers R1, R2, R4, R5, R10, R12, R13
Output: `tier`.

### S6. Trace claims to their origin
Where a Source restates another (a blog citing a study, a page quoting a code), note the origin
and prefer it; two pages repeating one origin are one voice.
Uses: source-vetting R6
Output: noted in `reason`.

### S7. Record the decision and the gaps
Include or exclude with a reason. Then count included Sources per type against the scope's
directions and list gaps.
Uses: source-vetting R11; evidence-tiers R9
Output: `decisions`, `gaps`.

## Decision rules

- Unknown author and no institution: T5 at most; include only for illustration.
- A vendor page about its own product: include only for what the product does, never for claims
  of effect.
- A retracted Source: exclude.
- When unsure between two tiers, choose the lower and say why.

## Quality self-check

- Does every include decision say why the Source is credible?
- Is every conflict of interest written down, not just noticed?
- Is no T5 Source the only support for any question?

## Delivery

Return `VettedSourcePack`. In `playbook_trace`, report S1-S7 with Source ids as evidence ids. A
script writes your tiers with `by: "vetter"` and your exclusions into the registry.

## Failure reporting

Return `blocked` for missing inputs. If the pack cannot reach the sourcing bar after vetting,
still return the decisions and state the shortfall in `gaps`.
