# Agents

Generated from `agents/*/agent.md` by `npm run agents:readme`. Do not edit by hand.

Each agent = contract (`agent.md`) + Playbook (`playbook.md`) + Toolbox (`toolbox/`) + the Skills it owns (`skills/`).

## Flow S — Skill Forge

| Agent | Job | Tools | Skills | Model | Output | Playbook |
|---|---|---|---|---|---|---|
| knowledge-extractor | Extracts Knowledge Items from vetted Sources, each with a verbatim quote and its location. | Read | knowledge-extraction, source-citation | claude-haiku-5-5 | KnowledgeItems | approved |
| skill-architect | Scopes a Skill or Playbook as the questions a practitioner must be able to answer and the source types needed to answer them. | Read | skill-scoping | claude-opus-5-5 | SkillScope | approved |
| skill-auditor | Audits a Skill draft: every rule traced, no unsupported or cherry-picked rule, disagreements handled openly. | Read | skill-auditing, evidence-tiers | claude-opus-5-5 | SkillAudit | approved |
| skill-smith | Drafts a Skill or Playbook from Knowledge Items only, with a Trace for every rule. | Read | skill-writing, counter-evidence | claude-opus-5-5 | SkillDraft | approved |
| source-scout | Finds candidate Sources of every required type for a scoped Skill. | Read, WebSearch, WebFetch | query-design, source-discovery | claude-sonnet-5-5 | SourceCandidates | approved |
| source-vetter | Judges each candidate Source for credibility, Evidence Tier, recency, and conflicts of interest, and assembles the Source Pack. | Read | source-vetting, evidence-tiers | claude-opus-5-5 | VettedSourcePack | approved |

## Flow A — Opportunity Research

| Agent | Job | Tools | Skills | Model | Output | Playbook |
|---|---|---|---|---|---|---|
| community-analyst | Finds recurring questions and frustrations in collected Reddit and YouTube data. | Read | buyer-language, pain-framework, source-citation | claude-haiku-5-5 | CommunitySignals | approved |
| competitor-analyst | Maps existing products and free alternatives for each Topic and names the gaps and differentiation opportunities. | Read, WebSearch, WebFetch | marketplace-reading, positioning, source-citation | claude-sonnet-5-5 | CompetitorMap | approved |
| market-scout | Expands seed Niches into specific audiences inside the Wealth, Health, and Relationship pillars and collects open-web demand signals. | Read, WebSearch, WebFetch | pain-framework, specificity, query-design, source-citation | claude-sonnet-5-5 | WebSignals | approved |
| marketplace-analyst | Reads the owner's Gumroad and Whop screenshots for each shortlisted Topic and records what the listings show and do not prove. | Read | marketplace-reading, buyer-language, source-citation | claude-sonnet-5-5 | MarketplaceObservations | approved |
| opportunity-generator | Clusters Pain Points into at least 30 Candidate Topics, each for a reasonably specific audience. | Read | pain-framework, specificity | claude-opus-5-5 | CandidateTopicList | approved |
| pain-analyst | Turns collected signals into evidenced Pain Points with pillar, Pain Level, frequency, and buying intent. | Read | pain-framework, buyer-language, source-citation | claude-sonnet-5-5 | PainPointList | approved |
| topic-scorer | Scores each Topic from 1 to 5 on Pain Intensity, Buying Intent, Market Demand, Competition Gap, Specificity, and Reachability, citing evidence for every score. | Read | scoring-rubric, pain-framework, source-citation | claude-opus-5-5 | TopicScores | approved |

## Flow B — Product Strategist

| Agent | Job | Tools | Skills | Model | Output | Playbook |
|---|---|---|---|---|---|---|
| product-strategist | Defines the Product for the Selected Topic: Point A, Point B, Transformation, First Win, Product Promise, positioning, Product Format, and outline. | Read | transformation-map, product-promise, positioning, specificity, dense-product | claude-opus-5-5 | Blueprint | draft |

## Flow C — Product Build

| Agent | Job | Tools | Skills | Model | Output | Playbook |
|---|---|---|---|---|---|---|
| asset-designer | Designs the worksheets, checklists, and templates that get the buyer to the First Win. | Read | asset-design, product-promise | claude-sonnet-5-5 | AssetSet | draft |
| editor | Cuts a fact-checked Section to the shortest version that still moves the buyer toward Point B. | Read | dense-writing, buyer-language | claude-sonnet-5-5 | EditedSection | draft |
| evidence-synthesizer | Builds a Section's claims table: each claim with its sources, Evidence Tier, and whether the evidence agrees or conflicts. | Read | evidence-tiers, counter-evidence, source-citation | claude-opus-5-5 | ClaimsTable | draft |
| fact-checker | Checks every claim in a Section draft against the text of its cited source and the Evidence Tier rules. | Read | evidence-tiers, source-citation, fact-check-protocol | claude-opus-5-5 | FactCheckReport | draft |
| research-planner | Writes a Section's research brief: questions, scholarly and web queries, tier filters, and counter-evidence queries. | Read | query-design, evidence-tiers, counter-evidence | claude-sonnet-5-5 | ResearchBrief | draft |
| section-writer | Writes one Section from its claims table only, in the buyer's terms, as short as the job allows. | Read | dense-writing, buyer-language, source-citation | claude-sonnet-5-5 | SectionDraft | draft |
| web-researcher | Finds and fetches the web sources a research brief asks for that the scholarly APIs do not cover. | Read, WebSearch, WebFetch | evidence-tiers, source-citation | claude-sonnet-5-5 | WebSources | draft |

## Flow P1 — Creator Outreach

| Agent | Job | Tools | Skills | Model | Output | Playbook |
|---|---|---|---|---|---|---|
| creator-fit-analyst | Judges how well each filtered creator's audience fits a Product, citing the creator's own recent titles, descriptions, and transcripts. | Read | creator-fit, source-citation | claude-sonnet-5-5 | CreatorFitList | stub |
| outreach-writer | Writes one personal partnership email or direct message per approved creator, carrying the Offer, the terms link, and every legally required element. | Read | outreach-copy, disclosure-compliance | claude-sonnet-5-5 | OutreachDrafts | stub |

## Flow P2 — Partnership

| Agent | Job | Tools | Skills | Model | Output | Playbook |
|---|---|---|---|---|---|---|
| edition-writer | Rewrites a Product's Sections in a Creator Voice while keeping every claim and its citation unchanged. | Read | voice-writing, dense-writing, source-citation | claude-sonnet-5-5 | EditionSection | stub |
| launch-copywriter | Writes the Launch Kit copy: listing text, price suggestion, sales page, promo posts, and image prompts. | Read | launch-copy, buyer-language, product-promise | claude-sonnet-5-5 | LaunchKitCopy | stub |
| promo-monitor | Checks a Partner Creator's promotion for the required revenue-share disclosure and for exaggerated or unsupported claims. | Read | disclosure-compliance | claude-haiku-5-5 | PromoCheck | stub |
| reply-analyst | Classifies each creator reply and, for counter-offers, judges them against the user's limits and drafts an answer for the user to approve. | Read | negotiation, outreach-copy | claude-sonnet-5-5 | ReplyAssessment | stub |
| voice-analyst | Builds a Creator Voice profile from a creator's transcripts, captions, and channel art, with quoted examples for every trait. | Read | voice-analysis, source-citation | claude-sonnet-5-5 | CreatorVoiceProfile | stub |
