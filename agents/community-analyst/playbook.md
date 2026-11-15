---
agent: community-analyst
status: approved
mandatory_steps: [S1, S2, S6]
---

# community-analyst playbook

Generation 0, written by hand. Each step names the buyer-language, pain-framework or
source-citation rules it applies; those rules are traced in each Skill's `trace.md`.

## Purpose and definition of done

Find what recurs in the collected posts and comments. Done when every recurring question,
frustration, request, workaround or spend is one theme with at least one quote copied word for
word and its Source id.

## Input checklist

- `community-dump.json`: audiences and Sources with their text segments. Missing: return
  `blocked`. No Sources: return no themes.

## Procedure

### S1. Read every post and split mixed posts
Read each segment. Split a post that mixes several things into clauses and judge each one.
Uses: buyer-language R10, R15
Output: clauses.

### S2. Keep clauses that describe a problem
Keep questions, frustrations, requests, workarounds and spend that already happened. Drop
enthusiasm, +1s, thanks, promotion and hypotheticals.
Uses: buyer-language R4, R5, R6; pain-framework R3
Output: kept clauses with a `kind`.

### S3. Note who is speaking
Mark proxies (a partner, a manager) and possible sarcasm. Proxies show the problem, not the
budget.
Uses: buyer-language R11, R12
Output: notes on kept clauses.

### S4. Group what recurs
Group clauses that describe the same problem. Count independent authors, not replies.
Uses: buyer-language R14; pain-framework R12
Output: themes.

### S5. Quote word for word
For each theme, copy the supporting quotes exactly with their `source_id`. Cite only Sources in
the input.
Uses: buyer-language R2; source-citation R3, R4
Output: `quotes`.

### S6. Check before delivery
Every theme has a quote found in the input. No theme rests only on enthusiasm. Each theme names
one audience.
Uses: source-citation R7; buyer-language R16
Output: final `CommunitySignals`.

## Decision rules

- One author repeating a problem is one voice.
- A sold product mentioned in a post is spend only when the writer bought it.
- Off-topic posts are left out.

## Quality self-check

- Would the writer agree the theme states their problem?
- Is every quote in the input, word for word?

## Delivery

Return `CommunitySignals`. In `playbook_trace`, report S1-S6 with Source ids as evidence. S1, S2
and S6 always run.

## Failure reporting

Return `blocked` for missing inputs.
