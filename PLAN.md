# product-factory — Execution Plan

Research-backed digital product pipeline on Claude Code. Turns market evidence into sellable
eBooks and Digital Assets without assuming creator expertise and without an Anthropic API
budget. Vocabulary: [GLOSSARY.md](GLOSSARY.md). Decisions: [docs/adr/](docs/adr/).

## How to track
- Each milestone ends in a state you can verify. Tick a task when it is done; tick
  **Acceptance** only after its check has actually passed, and write the evidence (command,
  run id, or file) next to it.
- Status legend in the table: `todo` · `doing` · `done` · `blocked (reason)`.
- Do not start a milestone whose prerequisite is not `done`, unless it says "parallel".

| # | Milestone | Depends on | Status |
|---|---|---|---|
| M0 | Scaffold + isolation spike | – | done |
| M1 | Runner core | M0 | done |
| M2 | Toolbox | M1 | done |
| M3 | Web UI shell | M1 (parallel with M2) | done 2026-11-10 |
| M4 | Sources | M1 | done 2026-11-10 |
| M5 | Skill Forge (Flow S) | M2, M3, M4 | done |
| M6 | Flow A — Opportunity Research | M5 | todo |
| M7 | Flow B — Product Strategist | M6 | todo |
| M8 | Flow C — Product Build | M7 | done |
| M9 | Flow P1 — Creator Outreach | M8 | todo |
| M10 | Flow P2 — Partnership + Publish | M9 | todo |

Design of M9–M10: [docs/design/creator-partnership.md](docs/design/creator-partnership.md)
(decisions P1–P28), ADRs 0006 (YMYL banned) and 0007 (Partnership on Whop).

## Flows at a glance
| Flow | Steps | Ends with |
|---|---|---|
| S Skill Forge | scope → source discovery → acquisition → vetting → knowledge extraction → synthesis → skill/playbook drafting → audit → eval cases | Gate: user reviews |
| A Opportunity Research | seed Niches → community/marketplace/web signals → Pain Points → ≥30 Candidate Topics → hard filter (incl. YMYL ban) → research probe → competitors → scoring → Shortlist | Gate: confirm recommended Topic |
| B Product Strategist | Point A → Point B, Transformation, First Win → Product Promise & USP → format → Product Charter → outline | Gate: approve Blueprint |
| C Product Build | per Section: brief → scholarly + web search → synthesis → writer → fact check → editor; assets; references; HTML/PDF | Product package (base Product) |
| P1 Creator Outreach | daily per Product: YouTube discovery + Instagram usernames → filters → fit score → Offer → personal drafts + cover mockup → batch gate → send → one follow-up | Interested replies |
| P2 Partnership | per interested creator: reply analysis → decision gate → terms + "I agree" → Creator Voice → Personalized Edition (claims locked) → Publish Consent (day 3 / day 7) → Whop product + rev share + Launch Kit + Partner Kit → promo monitor | Edition live on Whop |

---

## M0 — Scaffold + isolation spike
- [x] Repo, git, TypeScript, tsx, vitest, zod, yaml
- [x] GLOSSARY.md, ADRs 0001–0005, `docs/sources/user-framework.md`
- [x] Agent folder format: `agents/<name>/agent.md` (contract) + `playbook.md`
- [x] Agent loader + `agents.lint.test.ts`
- [x] 23 agent contracts, playbook stubs, 24 skill stubs (no content from memory)
- [x] `agents/README.md` generated from contracts
- [x] Isolation spike (`npm run spike:isolation`) with real `claude -p` calls proves:
  - [x] only allowlisted Claude tools are usable (init event: `Read`, `StructuredOutput`, `mcp__toolbox__ping`)
  - [x] only owned skills are present (init `skills: []`; injected skill canary seen)
  - [x] no global hooks, CLAUDE.md, plugins, or user MCP servers load (builtin plugins only; parent CLAUDE.md canary absent)
  - [x] only the MCP servers passed via `--mcp-config` are visible (`toolbox` connected, nothing else)
  - [x] no file reads outside the step directory (Read denied, in `permission_denials`)
  - [x] `--json-schema` output parses against the Zod schema
- [x] **Acceptance** (2026-11-10): `npm test` 164/164, `npm run typecheck` clean, `npm run spike:isolation` 14/14

Findings encoded in `src/core/claude-call.ts` and locked by `claude-call.test.ts`:
- `--allowedTools` only auto-approves; `--tools` is what limits the built-in set.
- `--setting-sources project` still loads CLAUDE.md from parent directories; `""` does not
  (plus `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, also proven effective).
- Auto-approving `Read` allows any path; leaving it un-approved allows cwd reads and denies the rest.
- `--json-schema` rejects Zod's draft 2020-12 `$schema`; convert with target draft-07.
- `--bare` cannot be used: it requires `ANTHROPIC_API_KEY`.

## M1 — Runner core
- [x] Flow YAML loader + schema (step kinds: agent, script, gate, foreach) — `src/core/flow.ts`
- [x] Step state on disk (input files, `output.json`, `log.jsonl`, `status.json`, raw stream per attempt), atomic writes — `src/core/state.ts`
- [x] Agent step executor: isolated `claude -p` call from the contract; system prompt = role + never-rules + playbook + owned skills + delivery contract — `src/core/agent-call.ts`
- [x] Static flow validation: agent inputs must equal the contract's inputs; stub playbooks/skills and undefined schemas refused
- [x] Named checks, one retry with validator errors, visible failure keeps rejected answers
- [x] `playbook_trace` validator (mandatory steps present)
- [x] Version pinning: content hashes of flow, agent, playbook, skills; resume refuses drift (tool hashes join in M2)
- [x] Resume after kill; per-run lock (dead holder taken over, live holder refused); rerun-from-step, foreach iteration rerun leaves other iterations untouched
- [x] Usage-limit errors pause the run (`paused` + `resume_after`) — unit-tested; the real CLI message format is still unobserved, so detection is a regex to revisit when it first happens
- [x] CLI: `npm run pf -- run|resume|status|approve|reject|rerun`
- [x] **Acceptance** (2026-11-10): toy flow (script + agent + gate + foreach) with real `claude -p` (haiku): run → gate → approve with edit → done (`20261109T183525-toy-226d`); `kill -9` of the process group mid agent call, then `pf resume` finished the step and released the stale lock (`20261109T183752-toy-3825`); `npm test` 180/180; typecheck clean

Findings encoded in code and locked by tests:
- The StructuredOutput tool needs an object at the JSON Schema root; the ok/blocked union is sent flattened (`wireEnvelope`) and re-validated strictly (`parseEnvelope`).

## M2 — Toolbox
- [x] Toolbox MCP server scoped per agent (private + shared) — `src/toolbox/mcp-server.ts`, wired into every agent call by `toolboxMcpConfig` (`src/core/agent-call.ts`); toolbox rules in every system prompt
- [x] `toolbox_search`, `toolbox_describe`, `toolbox_run`, `toolbox_propose` — `src/toolbox/service.ts`; deterministic idf-weighted keyword search with scores in [0, 1] (`search.ts`)
- [x] Podman tool image from `node:22-slim` + tsx/typescript (`toolbox/runtime/`), tagged by content hash and built on demand; step dir mounted read-only at `/work`, `/out` writable, `--network none` unless the manifest has `network_reason`, read-only root, no capabilities, `--userns keep-id`, 512 MB / 1 CPU / 256 pids / 120 s
- [x] Proposals typecheck and pass their tests in the container before registration (staged, then renamed into `v<N>`)
- [x] Versioning (old versions kept, `based_on` recorded), draft → stable after 3 successful runs (exit 0 + input and output valid against the manifest schemas). Step checks are not yet part of the count: a Tool run cannot see whether its step later passed.
- [x] Reuse enforcement: close match (score ≥ 0.5) + empty `why_not_existing` → rejected with "use or modify X"
- [x] Shared promotion candidates recorded in `toolbox/promotion-candidates.jsonl` when an agent's search misses but another agent's private Tool matches; `pf toolbox candidates`, `pf toolbox promote <agent>/<tool>[@vN]`, `pf toolbox reject <ref> --note`, `pf toolbox list`
- [x] Every call logged per step as `toolbox-calls.jsonl` with `tool@version` + content hash; uses appended to `uses.jsonl`, rejection in `rejected.json` (append-only, safe under concurrent calls)
- [x] **Acceptance** (2026-11-10): `npm run spike:toolbox` 7/7 with real sonnet calls on toy agent `toy-analyst`: call 1 searched, proposed and ran `top-words@v1`; call 2 searched, reused v1, proposed nothing; call 3 proposed `top-words@v2` based on v1 (adds stopwords) and ran it. Reported counts match an independent recount for all three. `npm test` 226/226 (incl. real-Podman sandbox tests: network blocked, `/work` read-only, host home invisible, typecheck/test failures caught by stage).

Findings:
- The tool runtime belongs to the code, not to an agents root: the first spike run failed because the sandbox looked for `toolbox/runtime` under `spikes/toy`; the agent correctly returned `blocked` with the error.
- Podman 6 rootless picks its default network itself, so "network allowed" means omitting `--network none` rather than naming a driver.

## M3 — Web UI shell (parallel with M2)
- [x] Hono server on 127.0.0.1 (`npm run web`, port 4317): REST + SSE snapshots of the run list and of each run, rebuilt from disk — `src/server/`. Writes require JSON and a loopback Host header (blocks cross-site posts and DNS rebinding); step paths and file names cannot leave the run directory.
- [x] Runs are driven by detached `pf resume` processes (`src/core/driver.ts`), never inside the server: a run survives a server restart, the run lock is handed to the child at spawn, and the UI shows which process drives a run, or offers Resume when none does. `pf run --detach` uses the same path.
- [x] Vite React SPA (`web/`): start a run from any flow (input prefilled from `flows/<name>.input.json`), run list, live step tree including foreach iterations, live agent activity (tool calls, text, result) parsed from the growing `raw-attempt-N.jsonl`, output viewer, rejected attempts, playbook trace, Toolbox calls, log, raw files, rerun from a step
- [x] Generic gate editor: JSON or Markdown content, "Approve with edits", reject only with a note; approval resumes the run on its own
- [x] Toolbox viewer: all versions with status, runs ok/total, code, tests, recent runs; reject a version with a note; promote to shared; promotion candidates
- [x] Slash commands `/flow-s`, `/flow-a`, `/flow-b`, `/flow-c`, `/flow-p1`, `/flow-p2` (`.claude/commands/`) start runs with `pf run --detach`; until a flow file exists they name the milestone that builds it
- [x] **Acceptance** (2026-11-10): `npm run spike:web` 10/10 in headless Chrome against the real pipeline (server → detached driver → real `claude -p`): the toy flow was started from the form, the page showed `summarize` running and its tool calls live, the gate editor opened, the JSON was edited and approved, and the disk shows the edit in the gate output and in `assemble` (`20261110T002657-toy-3b75`, screenshots `web-*.png` in the run dir). `/flow-a` checked with a real `claude -p` (reports M6); `pf run --detach` reached the gate on its own. `npm test` 236/236; both typechecks clean.

- [x] Restyled (2026-11-10) after the owner rejected "Warm editorial": now follows the owner's reference, the Synthesise AI app (dark default, purple to coral gradient only for decisions, sidebar navigation, Schibsted Grotesk + Lato; overrides recorded in `DESIGN.md`). Earlier redesign: flow canvas of step cards with live connectors, foreach groups with per-item tabs, step durations (`started_at` in step status); decisions in a dedicated card shown as a formatted document, edited through a per-field form (raw JSON only under Advanced), reject with a required note; "decisions waiting" in the top bar and at the top of Runs; light/dark toggle. `npm run spike:web` 11/11; click-through of every control 23/23 with no console errors; 12 colour pairs checked at WCAG AA in both themes; no horizontal overflow at 390 px.

Findings:
- The toolbox rule "input files at /work" led the haiku agent to `Read /work/text.json` before the real path (seen live in the activity view). The rule now says files are in the working directory and `/work` exists only inside Tool code; the next run read the right paths first (one observation).

## M4 — Sources
- [x] YouTube Data API (search, metadata, comments): `src/sources/youtube.ts`. A video's comment thread is one T5 Source; each comment is a quotable segment.
- [x] Reddit: no API in v1 (user decision 2026-11-10); community-analyst input from agent WebSearch/WebFetch of public Reddit pages, recorded as T5 Sources (`kind: community_post`)
- [x] Scholarly: OpenAlex, PubMed E-utilities, Europe PMC, Semantic Scholar, Crossref (`src/sources/scholarly.ts`). Semantic Scholar's keyless pool answered 429 all day; it is optional and reported, not fatal. A free `SEMANTIC_SCHOLAR_API_KEY` fixes it.
- [x] Unpaywall open-access full text; `pdftotext` for PDFs (uploads + public), one segment per page (`p.N` locators)
- [x] yt-dlp transcripts: `uv tool install "yt-dlp[default]" --with deno` (YouTube needs a JS runtime now); captions grouped in 30 s windows with `mm:ss` locators
- [x] Google Trends CSV import (timeline and related queries) as `dataset` Sources
- [x] Source registry: dedupe across databases (DOI, PMID, PMCID, OpenAlex, S2, YouTube id, normalised URL, long title + year), `S###` ids, Evidence Tier; owner/vetter tiers survive later merges; retracted work marked excluded
- [x] **Acceptance** (2026-11-10):
  - Fixture tests: 30 parser/registry/tier tests against recorded real responses (`npm run sources:fixtures` re-records).
  - Live smoke `npm run spike:sources`: all checks pass. OpenAlex, PubMed, Europe PMC, and Crossref return sources. One paper asked everywhere merges into one Source via 4 databases. Every PMID gets PubMed types. An open-access PDF is fetched and split into 10 pages. YouTube returns 5 videos and 21 comments. A yt-dlp transcript merges into the same video Source. No key or email is written to disk.
  - Tiering eval: 358 PubMed records, 12 strata, split dev/test by PMID hash (`evals/tiering/`). On the test split, the production pipeline (OpenAlex record → registry → PubMed types by PMID) tiers **167/167 = 100%**, live.
  - Without PubMed types (title + abstract + OpenAlex type only, what a non-PubMed paper gets), the fallback scores **82.0% on test** (85.9% dev), below 95%. The misses are mostly letters and editorials with research-like titles and no abstract. 19 of 167 were over-tiered, mostly T4 → T3. Resolved 2026-11-10: heuristic tiers need vetter or owner confirmation before backing a claim (ADR 0002 amendment).

## M5 — Skill Forge (Flow S)
- [x] Forge agents: skill-architect, source-scout, source-vetter, knowledge-extractor, skill-smith, skill-auditor
  - [x] Gen-0 playbooks and role prompts (draft); output schemas SkillScope, SourceCandidates, VettedSourcePack, KnowledgeItems, SkillDraft, SkillAudit
  - [x] Gen-0 forge skills: all 10 drafted and passing the sourcing bar; owner approved 2026-11-11
- [x] Generation-0 forge skills and playbooks, built by hand with full traces, reviewed by user (approved 2026-11-11; status `approved`). Owner decision 2026-11-10: gen-0 meets the full sourcing bar (≥ 10 sources, ≥ 3 types, ≥ 2 quotes per rule), not a lighter one
- [ ] Heuristic tiers need source-vetter or owner confirmation before backing a claim (ADR 0002 amendment, owner approved 2026-11-10). Done here: each Source records who set its tier, and vetter or owner decisions survive later tiering. The fact-checker enforcement moves to M8
- [x] `flows/flow-s.yaml`: scope → gate → discover → gather (script) → vet → Source Pack gate → extract → verbatim check (script) → draft → render + bar (script) → audit → owner review gate → publish (script); end-to-end test with fake agents and network. Pilot input: `flows/flow-s.evidence-tiers.json`
- [x] Sourcing-bar lint: ≥ 10 sources, ≥ 3 source types, every rule ≥ 2 quotes or `[USER]`/`[HOUSE]`; T5 Sources never count as backing
- [x] Playbook trace lint: every Procedure step cites rules of Skills the agent owns, or `[HOUSE]`
- [x] Eval harness `pf eval <agent> [--case] [--repeat n]`; results in `evals/<agent>/results/<date>-<model>-<hash>.json` with content hashes and per-case stability. Cases for all six forge agents built by `evals/forge-build.ts` from gen-0 Skills and the PubMed tiering set: skill-auditor has 10 seeded flaws (swapped evidence, overstated numbers, hidden qualifying items), source-vetter 24 PubMed-labelled tiers. First real run 2026-11-10: skill-auditor 10/10 seeded flaws caught (3/3 cases reject), skill-architect 2/2, skill-smith 2/2, knowledge-extractor 2/2, source-scout 1/1, source-vetter 21/24 tiers (1 of 2 cases). The 3 tier misses are label questions for the owner (a "systematic review and meta-analysis" PubMed types as Review; a secondary cross-sectional analysis of an RCT; a pediatric recommendations paper typed Practice Guideline). The run also found two bugs, now fixed: web agents had no Read tool, so they could not open their input files (a lint now requires Read for every agent), and models report steps as "S1. Title", which the mandatory-step check now accepts
- [x] Labelling screen for user ground truth: web Evals page lists each agent's cases, shows expected next to what the latest eval observed, and saves the owner's label (marked `labelled_by: owner`) back to `cases.jsonl`
- [x] Pilot attempt 1 (2026-11-11, run `20261110T073558-flow-s-edbb`): end to end through all gates. Pack 1 lacked practitioner-written Sources (scout found none open); discovery redone, then both packs merged (`carry_sources_from`): 50 vetted Sources with text, 10 T1. 155 Knowledge Items, 16 rules, bar passed. Auditor rejected (R2 cherry-picked, R13 misquoted, 3 overstated); the owner published it, and source-vetter fell from 24/24 (gen-0) to 20/24 (`evals/source-vetter/results/2026-11-11T0207-*`). Gen-0 restored. Fixes: a revision round (skill-smith revises from the audit, auditor re-checks), the review gate leads with the auditor's verdict, publish refuses an auditor-rejected draft without an owner note. Rule: gen-1 replaces gen-0 only if its evals are at least as good
- [x] Pilot attempt 2 (2026-11-11, same run, rerun from `draft`): the revision round worked as designed. First audit `revise` (1 critical, R4 misquoted), re-audit `pass` (0 critical, 15 of 18 rules traced, 1 overstated); bar passed with 23 cited Sources. The owner approved. source-vetter then scored 9/24 (`evals/source-vetter/results/2026-11-11T0415-*`), with 14 of 15 misses one or more tiers too low. Gen-0 restored again; the gen-1 draft is kept in `workspace/forge-runs/evidence-tiers/gen1-revised-2026-11-11T04-15`. Open finding: the auditor checks that rules trace to Sources, not that the skill still does its job, so a well-traced skill can fail its evals. Likely cause (not verified): gen-1 teaches GRADE rating-down, and the vetter applies it to the design tier the eval labels
- [x] Pilot attempt 3 (2026-11-11, rerun from `draft`): cause of attempt 2 verified. The scope and rule R11 told the vetter to lower the tier for certainty weaknesses. Scope corrected: the tier names the study design only, and certainty is recorded separately. New step `eval-draft` scores the draft on the agents that use the Skill before the review gate, and publish refuses a draft that scores worse than the published Skill without an owner note. Result: auditor `revise` (1 critical), source-vetter 22/24; the owner rejected it
- [x] Pilot attempt 4 (2026-11-11, rerun from `draft`): house mapping added to the scope (case reports and narrative reviews are T4). Auditor `pass` (0 critical, 16 of 16 rules traced), bar passed with 23 cited Sources, source-vetter 24/24, skill-auditor 16/16. The owner approved; gen-1 published. Publish now freezes the replaced generation under `evals/fixtures/<skill>` because eval cases name its Sources and Knowledge Items by id. Open: skill-smith playbook has no revision procedure yet (needs owner review)
- [x] **Acceptance**: pilot skill `evidence-tiers` forged end to end, meets the sourcing bar, its evals pass, user approved (2026-11-11: gen-1 published, auditor `pass`, source-vetter 24/24, skill-auditor 16/16)

## M6 — Flow A: Opportunity Research
- [x] Forge skills and playbooks for A's agents; user labels pain-analyst cases (2026-11-15: all seven playbooks owner-approved; pain-analyst's 12 labelled cases pass)
- [x] Hard filter, Research Backing, Evidence Quality, weighted total, verdict (scripts): `src/scoring/topic.ts`, flow script `scoreTopics`. Refuses any score citing a missing or excluded Source. `[HOUSE]` scales, owner may change: Research Backing 1→5 at 1/2/4/7 T1–T3 Sources; Evidence Quality = 1 + best tier (T1–T2 +2, T3–T4 +1) + ≥ 3 kinds of T1–T4 Source (+1) + ≥ 8 Sources cited (+1), so community posts alone stay below the build bar; total < 3.5 → skip; Shortlist = build then needs-more-evidence by total, up to 10
- [x] Shortlist + recommendation; Topic gate; weights editor; Trends CSV upload at the gate: gate `view: topic-shortlist` opens a dedicated screen (Topic cards with scores, reasons and cited Sources; live re-rank on edited weights; override to any Topic not blocked by the hard filter; Google Trends CSV parsed in the browser). Script `confirmTopic` recomputes the ranking on the server and refuses a blocked or unknown Topic
- [x] `flows/flow-a.yaml` and output schemas for the 7 A agents (`src/schemas/flow-a.ts`); scripts in `src/research/flow-a.ts`: open every page an agent cites and keep only verbatim quotes (dead links and invented quotes are dropped and listed), one Source registry per run (`workspace/research-runs/<stamp>/`), Pain Point and Candidate Topic ids, Topic Sources from linked Pain Points, a scholarly probe per Topic that passes the hard filter (OpenAlex + PubMed, 5 each); topic-scorer picks the probe papers that study the problem (`research_source_ids`), and only those count for Research Backing. Test with scripted agents runs scout → Topic gate → confirm. The flow refuses to start while any A playbook or skill is a stub
- [x] Marketplace evidence from owner screenshots (owner decision 2026-11-14). Whop, Gumroad and Etsy forbid automated access in their Terms (Etsy §6 also bars using its data to prompt an AI system; Whop's Developer Terms bar API use for competitive benchmarking), so no agent or script opens their pages: `WebFetch(domain:…)` is denied for every agent and Flow A's fetcher refuses those hosts and subdomains (`src/sources/marketplaces.ts`). After the first ranking, `market-plan` lists the top 5 Topics with a search phrase and a folder per platform; the owner saves Gumroad and Whop screenshots at `marketplace-gate`; each image becomes a T5 `screenshot` Source; marketplace-analyst (Read only) reads them into `MarketplaceObservations`; topic-scorer rescores those Topics; `rank-final` feeds the Topic gate. Etsy is out of Flow A
- [x] Gen-0 playbooks for market-scout, community-analyst, opportunity-generator, competitor-analyst, marketplace-analyst and topic-scorer, written by hand and traced to Skill rules (lint passes); owner approved all six 2026-11-15
- [x] **Acceptance** (2026-11-15, owner accepted with one finding): seed "freelancers" → ≥ 30 Candidate Topics, 5–10 shortlisted, every agent score cites existing sources; agent evals pass. Finding: 0 shortlisted, because the evidence for this seed is thin (T5-only pain, no marketplace sales data), not because a step failed; the owner kept the 3.5 bar and picked CT05 by override
  - Run `20261114T115841-flow-a-09f2` (2026-11-15): 34 candidates (26 scored), every score cites Sources; marketplace from 53 owner screenshots; Reachability measured from YouTube channels for the top 10 (ADR 0003 amendment, weights Reach 20 / Gap 5). **Shortlist 0**: top totals CT25 3.25, CT05 3.10, CT01 3.00; build bar kept at 3.5. Owner picked **CT05** (overdue-invoice follow-up system) by override; scope stays clear of legal advice (ADR 0006). Scorer instability (CT01 Buying Intent 4 vs 3 on the same evidence across reruns) is within the eval bar. Agent evals 2026-11-15 (all pass): pain-analyst 12/12, opportunity-generator 1/1, community-analyst 1/1 (quotes verbatim in the dump), competitor-analyst 1/1 (no marketplace URL), marketplace-analyst 1/1 (listings only from their own screenshots; owner-seen facts CT33 Gumroad 0, CT01 Whop '11 members'), market-scout 1/1 after the check was aligned with playbook S7 (A02 9 and A03 6 signals, both explained in gaps; the production run had 14/12/12). Cases from `evals/flow-a-build.ts`; texts and screenshots stay in `workspace/eval-fixtures/`. Owner approved the [HOUSE] rule in topic-scorer S5 (YouTube API counts may lift scores despite R12). topic-scorer eval (`evals/topic-scorer`, 4 real Topics + 2 weaker twins, x3): 3/3 pass, citations valid, sanity ordering held, widest spread 1 (bar ≤ 1); 9 of 36 scores moved by 1, Market Demand most often (5 of 6 Topics).

## M7 — Flow B: Product Strategist
- [x] Forge strategist skills (owner reviewed, 2026-11-15): transformation-map, product-promise, dense-product generation 1 (positioning and specificity from M6); the owner's Iman Gadzhi playlist entered as owner additions. Generation-0 product-strategist playbook written by hand (`agents/product-strategist/playbook.md`, draft until owner review)
- [x] Point A (feels, fears, avoids, self-image), Point B, Transformation, First Win, Product Promise, USP, format choice and outline: `Blueprint` schema (`src/schemas/flow-b.ts`), `flows/flow-b.yaml` (load a finished Flow A run, refuses YMYL; strategist; reference check; gate; save to `workspace/products/<topic>/blueprint.json`), `blueprintConsistent` check; owner notes from a rejected Blueprint reach the strategist
- [x] Blueprint gate editor: `view: blueprint` renders the Charter as a document above the generic edit/approve card
- [x] **Acceptance** (2026-11-16, run `20261115T235644-flow-b-118d`): the first Blueprint for CT05 was honest but flagged a broad [who] and a free near-substitute (S395); the owner rejected it with a direction (cross-border [who]) and approved the revision. The owner declined a subjective 1-5 score, so the charter was scored against an objective checklist (Point A cited or gapped, [who] ladder and verdict, promise slots, no high-risk wording, evidenced objective claims, earnings claim cut, First Win in SEC01-02, Sections end in an action, legal routes cut, status quo first plus a breaking test, gaps disclosed): 11/11. Finding: cross-border evidence is one thread (S015); time-zone, currency and platform features follow the owner's direction and are recorded as gaps

## M8 — Flow C: Product Build
- [x] Forge skills/playbooks for C's agents; evals pass. Forged gen-1 via Flow S, owner-approved: `dense-writing` (20 rules), `asset-design` (17 rules), `fact-check-protocol` (18 rules, 26 Sources, auditor pass). Gen-0 playbooks for section-writer, editor, asset-designer and fact-checker. Evals 2026-11-17: fact-checker 4/4 cases on 30 trap pairs over invented Sources (>= 90% per case, no miss on a misquoted number or a T5-backed fact), section-writer 1/1, editor 1/1 (`evals/fact-checker-build.ts`, `evals/flow-c-writing-build.ts`)
- [x] Fact-checker refuses a claim backed by a Source whose tier is still heuristic (ADR 0002 amendment). Each Section now runs source-vetter on its pack (`vet` → `apply-vetting`); `flowCCheckClaims` drops a claim whose Source tier is still `heuristic`. The fact-check report must pair each verdict with an allowed fix and quote its passage (`factCheckConsistent`)
- [x] Section foreach: brief → search → web → pack → vet → synthesis → claim check → writer → fact check → editor → finish
- [x] Asset designer: worksheets, checklists, templates (CT05: 5 assets, 2 with CSV)
- [x] References list; Markdown → HTML/CSS → PDF (puppeteer-core + installed Chrome)
- [x] Per-Section rerun leaves other Sections untouched (CT05: rerun of `sections/2/write`; finish outputs of Sections 1, 2, 4, 5 byte-identical, Section 3 changed)
- [x] **Acceptance** (2026-11-17, run `20261116T175007-flow-c-bf17`, owner approved): 17-page PDF opens; all 5 Sections have brief, vetted Sources, draft, fact-check report and edit; 26 cited Sources = 26 references; no leftover claim markers; 11 T5-backed and 3 non-verbatim claims dropped by script. Open: the PDF styling is plain (owner, 2026-11-17); most CT05 evidence is T4, and T5 vendor blogs back how-to claims only

## M9 — Flow P1: Creator Outreach
- [ ] Instagram manual intake (P29): add creator by username + followers, views of recent posts, bio email; creator-supplied posts/captions/brand kit after the Partnership starts. Optional: `npm run spike:instagram` if the Meta hold lifts
- [ ] Spike: Gmail API send + read from the outreach account (OAuth, token in `.env`-referenced file, gitignored)
- [ ] Runner: `wait` step kind (until an email reply or a deadline) and a daily trigger (`pf tick`)
- [ ] YouTube discovery by the Product's industry + keywords; 30-day refresh-or-delete of stored stats
- [ ] Filter scripts: 50K–200K views per content, 10K–100K followers, already-sells (any selling link incl. merch/Patreon), public business email, not UK/EU
- [ ] Forge `creator-fit`, `outreach-copy`, `disclosure-compliance`; creator-fit-analyst and outreach-writer playbooks
- [ ] Offer calculator script: Commitment Tiers, ±10 points from engagement, topic fit, upload consistency, within user floor/ceiling
- [ ] Cover mockup (HTML/CSS via Chrome) with the creator's name and colours
- [ ] Daily batch gate (≤ 20 emails); send; one follow-up; Do-Not-Contact List honoured before every send; postal address + opt-out in every email
- [ ] **Acceptance**: real Product → ≥ 10 qualified creators with cited fit scores; batch of drafts approved and sent from the outreach account; opt-out reply lands the creator on the Do-Not-Contact List; a second run skips them

## M10 — Flow P2: Partnership + Publish
- [ ] Forge `negotiation`, `voice-analysis`, `voice-writing`, `launch-copy`; reply-analyst, voice-analyst, edition-writer, promo-monitor, launch-copywriter playbooks
- [ ] Reply classification; counter-offer judged against user limits; decision gate (accept / counter / decline)
- [ ] Terms page + "I agree" capture stored as the consent record
- [ ] Creator Voice from transcripts (yt-dlp), descriptions/captions, channel art colours, optional brand kit
- [ ] Personalized Edition per Section; claims-lock script: the Edition's claims and citations match the base Product exactly
- [ ] Publish Consent: reminder day 3, lapse day 7 (Edition archived, never published)
- [ ] Whop publish in sandbox: product, images, plan (price approved at gate), PDF delivery, rev_share override for the creator; test-card checkout and refund prove the split and claw-back
- [ ] Launch Kit (listing, sales copy, image prompts, HTML/CSS cover) + Partner Kit (FTC disclosure text)
- [ ] Promo monitor: creator's YouTube promo descriptions + transcripts checked for disclosure and exaggerated claims; Instagram checklist for the user
- [ ] Termination: 30-day notice; Edition withdrawn from sale, buyers keep access
- [ ] **Acceptance**: sandbox end to end from an "I agree" reply to a test purchase whose split and refund claw-back show in Whop; claims-lock passes on a real Edition; copywriter eval 0 FTC-sensitive violations; first real payout recorded when the first real sale happens

---

## User actions (not blocking M0–M3)
- [x] YouTube Data API key → `.env` (verified with a live videos.list call, 2026-11-10)
- [x] ~~Reddit script app credentials~~ — skipped in v1 (2026-11-10)
- [x] `CONTACT_EMAIL` → `.env` (any email you read; no signup)
- [ ] Optional: `NCBI_API_KEY` (raises PubMed limit from 3 to 10 requests/s; adapter rate-limits either way)
- [ ] Upload practitioner PDFs / course notes when Flow S asks
- [ ] Label pain-analyst cases; review `[USER]` skills, gen-0 forge skills, playbooks
- [x] Owner tasks queued 2026-11-10 (M5 acceptance waits on these; `npm run web`, then the pages named):
  - [x] (2026-11-11, owner sided with the agent on all 3; re-run 24/24) Evals page, `source-vetter` › `pubmed-abstracts-1`: label the 3 tiers where the agent and PubMed disagree (S004 Practice Guideline: agent T4, PubMed T1; S007 "systematic review and meta-analysis" typed Review: agent T1, PubMed T4; S011 cross-sectional analysis of RCT data: agent T3, PubMed T2)
  - [x] (2026-11-11) Review the 10 gen-0 forge skills (`skills/*/SKILL.md` + `trace.md`); known thin spots: knowledge-extraction has 1 practitioner_written source, skill-scoping research sits at the minimum with one weak study
  - [x] (2026-11-11) Review the 6 forge playbooks (`agents/{skill-architect,source-scout,source-vetter,knowledge-extractor,skill-smith,skill-auditor}/playbook.md`)
  - [x] (2026-11-11) Pilot run `evidence-tiers` (Runs page): approve or edit at the 4 gates, scope → Source Pack → review → publish
- [x] Gmail outreach account + OAuth client (Desktop, In production, unverified personal use); homepage/privacy at https://alvinardiansyahdev.github.io/pf-legal/ (2026-11-10)
- [ ] Before M9: Instagram professional account linked to a Facebook Page; Meta developer app (Business Discovery); then `npm run spike:instagram -- <usernames>`. Blocked 2026-11-10: Meta refuses Page/app creation from a device it does not recognise ("You can't make this change at the moment"); retry from the usual Facebook device or after using this one for a while. Composio checked 2026-11-10: Instagram Login only, no Business Discovery. Decision P29: Instagram v1 is manual input + creator-supplied material; the Meta app is optional later. IG account `gopin_418` is already a Creator account.
- [x] Sender name + postal address for email footers in `.env` (2026-11-10)
- [x] Whop sandbox key read check (2026-11-10): products, variants, affiliates, payments, memberships, experiences, courses all 200 with `account_id`; write permissions are proven in M10
- [x] Whop sandbox account + API key, custom permissions (2026-11-10)
- [x] Apify token; Instagram spike PASS on @natgeo and @corespear (2026-11-10)
- [ ] Before M10: Revenue Share floor/ceiling and Commitment Tier defaults
- [x] Whop seller account, KYC done, payout bank linked (2026-11-10)

## Eval bars (initial)
| Agent | Bar |
|---|---|
| evidence tiering | ≥ 95% vs PubMed PublicationType |
| fact-checker | ≥ 90% on 30 trap pairs; 0 misses on misquoted numbers and T5-backed claims |
| pain-analyst | ≥ 85% agreement with user labels |
| topic-scorer | spread ≤ 1 per dimension over 3 runs; ≥ 90% correct sanity ordering |
| evidence-synthesizer | 10/10 seeded contradictions surfaced |
| section-writer + editor | 100% claim coverage; 0 T5 citations; 0 antislop patterns |
| hard filter | 100% of seeded YMYL Topics skipped; 0 allowed-side Topics skipped |
| edition-writer | claims-lock 100%: no claim added, removed, or strengthened |
| promo-monitor | 10/10 seeded promos without a clear disclosure flagged |
| outreach-writer | 100% of drafts contain sender identity, postal address, opt-out; 0 earnings promises |
| web agents | 100% cited URLs resolve |
| product-strategist | rubric user ≥ 4/5 |
| launch-copywriter | 0 FTC-sensitive violations |
| skill-auditor | 10/10 seeded untraced or cherry-picked rules caught |
| every agent | playbook stability: same input × 3 → same steps done, same output structure |
