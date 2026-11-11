---
name: source-vetting
status: approved
generation: 0
summary: Judging credibility, recency, and conflicts of interest
source_directions: Information-literacy research; lateral reading; CRAAP-style criteria research
---

# source-vetting

How to decide whether a Source can be trusted, who is behind it, and whether it is still valid,
before it backs anything. Tiering the evidence itself is the evidence-tiers skill.
Generation 0: built by hand from the Sources in `source-pack.json`; every rule is traced in
`trace.md`. Flow S rebuilds it as generation 1.

## Rules

### R1. Read laterally: judge a Source by what others say about it
Do not decide credibility from the Source's own pages. Leave it and search for independent
information on the author, publisher, and funders, the way professional fact-checkers do.
Evidence: K001, K008, K013, K015, K007

### R2. Surface features are not credibility
A `.org` domain, a professional design, a mission statement, an About page, or citations can all
be produced by anyone. Never use them as the reason a Source is credible.
Evidence: K002, K005, K010, K011, K012

### R3. Find out who is behind it and what they want
Name the person or organisation responsible and any agenda: commercial, political, or advocacy.
A Source that hides its backers is a warning sign. An agenda does not make a Source false, but it
must be recorded and weighed.
Evidence: K009, K012, K014, K016, K017

### R4. Check funding and conflicts of interest
Record who funded a study or page. Industry-funded studies more often report results and
conclusions favourable to the sponsor, and that bias does not show up in standard risk-of-bias
checks; note it even when the methods look sound.
Evidence: K023, K024, K025, K001

### R5. Check expertise on this topic
Confirm the author or organisation has relevant expertise for this claim (training, publications,
role), from independent sources. A trustworthy person outside their field is still outside their
field.
Evidence: K017, K011

### R6. Trace the claim to where it started
Most web content repeats other content. Follow a claim, statistic, or quote back to its original
study or report and check it says what the citing Source says, in context. Cite the original.
Evidence: K019, K020, K021

### R7. Compare against better coverage and the expert consensus
Before relying on a single Source, look for other coverage of the same claim and for what
experts in the field agree on. A lone Source against the consensus needs stronger support.
Evidence: K018, K022

### R8. Check the Source has not been retracted or superseded
Before using a paper, check its retraction status on the publisher's page (notices are linked to
the article) and whether a newer version, update, or correction exists. Papers are retracted for
honest error as well as misconduct; either way the findings cannot be relied on. Retracted work
keeps being cited, often second-hand; do not rely on it.
Evidence: K026, K027, K028, K029, K030, K031

### R9. Checklist criteria help, but only in a wider context
Recency, authorship, purpose, and accuracy (CRAAP-style checks) remain useful questions, but
answer them from outside the Source (R1), not from what it says about itself.
Evidence: K003, K004, K011, K017

### R10. Lateral reading is learnable and quick; do it every time
Short training moves people from almost never reading laterally to doing it routinely. Do it for
every new Source, not only suspicious ones.
Evidence: K006, K007, K008

### R11. Record the vetting decision on the Source
For each Source write: who is behind it, funding or interest, relevant expertise, retraction or
update status, the tier (evidence-tiers), and a one-sentence reason. Set `tier.by = "vetter"`.
A Source with an undisclosed backer or a retraction is excluded with the reason recorded.
Evidence: [HOUSE]

## Worked examples

- A polished "Freelancer Income Report 2026" from a site with no named authors: lateral search
  shows it is published by an invoicing app that sells to freelancers. Record the commercial
  interest; usable for buyer language (T5) but not for income claims unless its data is traced
  to a survey with a stated method (R1, R3, R6).
- A blog post cites "a Harvard study" on multitasking: trace it to the original paper, check the
  paper says that, and cite the paper instead (R6).

## Counter-examples

- "It's a .edu page, so it's credible": surface feature (R2).
- "The About page says they are independent experts": read laterally instead (R1).

## Disagreements

Lateral-reading research argues the CRAAP deep-dive is no longer adequate (K002), while the same
author grants that each CRAAP check still has value (K003). We keep CRAAP's questions as a
checklist (R9) and require lateral reading to answer them (R1).
