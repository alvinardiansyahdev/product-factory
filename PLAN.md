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
| M2 | Toolbox | M1 | todo (next) |
| M3 | Web UI shell | M1 (parallel with M2) | todo |
| M4 | Sources | M1 | todo |
| M5 | Skill Forge (Flow S) | M2, M3, M4 | todo |
| M6 | Flow A — Opportunity Research | M5 | todo |
| M7 | Flow B — Product Strategist | M6 | todo |
| M8 | Flow C — Product Build | M7 | todo |
| M9 | YMYL path | M8 | todo |
| M10 | Flow D — Launch Kit | M8 | todo |

## Flows at a glance
| Flow | Steps | Ends with |
|---|---|---|
| S Skill Forge | scope → source discovery → acquisition → vetting → knowledge extraction → synthesis → skill/playbook drafting → audit → eval cases | Gate: user reviews |
| A Opportunity Research | seed Niches → community/marketplace/web signals → Pain Points → ≥30 Candidate Topics → hard filter → research probe → competitors → scoring → Shortlist | Gate: confirm recommended Topic |
| B Product Strategist | Point A → Point B, Transformation, First Win → Product Promise & USP → format → Product Charter → outline | Gate: approve Blueprint |
| C Product Build | per Section: brief → scholarly + web search → synthesis → writer → fact check → (YMYL safety) → editor; assets; references; HTML/PDF | Product package |
| D Launch Kit | listing, price suggestion, sales page, promo posts, image prompts, cover & mockups | Upload-ready kit |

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
- [ ] Toolbox MCP server scoped per agent (private + shared)
- [ ] `toolbox_search`, `toolbox_describe`, `toolbox_run`, `toolbox_propose`
- [ ] Podman tool image from `node:22-slim` + tsx; step dir mount only; `--network none` by default; limits
- [ ] Proposals typecheck and pass their tests in the container before registration
- [ ] Versioning (old versions kept), draft → stable after 3 successful uses
- [ ] Reuse enforcement: close match + empty `why_not_existing` → rejected
- [ ] Shared promotion candidates surfaced; user approval
- [ ] **Acceptance**: spike agent builds a tool; a second call reuses it; a third modifies it into v2

## M3 — Web UI shell (parallel with M2)
- [ ] Hono server: REST + SSE run progress
- [ ] Vite React SPA: run list, live step view, output viewer
- [ ] Generic gate editor (edit JSON/Markdown, approve, reject with note)
- [ ] Toolbox viewer (tools, versions, status, reject)
- [ ] Slash commands `/flow-s`, `/flow-a`, `/flow-b`, `/flow-c`, `/flow-d` call the same runner
- [ ] **Acceptance**: toy flow started, watched, and approved from the browser

## M4 — Sources
- [ ] YouTube Data API (search, metadata, comments)
- [ ] Reddit: no API in v1 (user decision 2026-11-10); community-analyst input from agent WebSearch/WebFetch of public Reddit pages, recorded as T5 Sources
- [ ] Scholarly: OpenAlex, PubMed E-utilities, Europe PMC, Semantic Scholar, Crossref
- [ ] Unpaywall open-access full text; `pdftotext` for PDFs (uploads + public)
- [ ] yt-dlp transcripts
- [ ] Google Trends CSV import
- [ ] Source registry: dedupe, `S###` ids, Evidence Tier classification
- [ ] **Acceptance**: fixture tests pass; live smoke test with real keys; tiering eval ≥ 95% vs PubMed PublicationType

## M5 — Skill Forge (Flow S)
- [ ] Forge agents: skill-architect, source-scout, source-vetter, knowledge-extractor, skill-smith, skill-auditor
- [ ] Generation-0 forge skills and playbooks, built by hand with full traces, reviewed by user
- [ ] `flows/flow-s.yaml`
- [ ] Sourcing-bar lint: ≥ 10 sources, ≥ 3 source types, every rule ≥ 2 quotes or `[USER]`/`[HOUSE]`
- [ ] Eval harness `pf eval <agent>`; results by date, model, and content hashes
- [ ] Labelling screen for user ground truth
- [ ] **Acceptance**: pilot skill `evidence-tiers` forged end to end, meets the sourcing bar, its evals pass, user approved

## M6 — Flow A: Opportunity Research
- [ ] Forge skills and playbooks for A's agents; user labels pain-analyst cases
- [ ] Hard filter, Research Backing, Evidence Quality, weighted total, verdict (scripts)
- [ ] Shortlist + recommendation; Topic gate; weights editor; Trends CSV upload at the gate
- [ ] **Acceptance**: seed "freelancers" → ≥ 30 Candidate Topics, 5–10 shortlisted, every agent score cites existing sources; agent evals pass

## M7 — Flow B: Product Strategist
- [ ] Forge strategist skills/playbook (USER-heavy, user reviewed)
- [ ] Point A (feels, fears, avoids, self-image), Point B, Transformation, First Win, Product Promise, USP, format choice, Product Charter, outline
- [ ] Blueprint gate editor
- [ ] **Acceptance**: charter for the selected "freelancers" Topic passes the rubric (user ≥ 4/5)

## M8 — Flow C: Product Build
- [ ] Forge skills/playbooks for C's agents; evals pass
- [ ] Section foreach: brief → search → synthesis → writer → fact check → editor
- [ ] Asset designer: worksheets, checklists, templates
- [ ] References list; Markdown → HTML/CSS → PDF (puppeteer-core + installed Chrome)
- [ ] Per-Section rerun leaves other Sections untouched
- [ ] **Acceptance**: PDF opens; every Section has brief, sources, draft, and fact-check report; references resolve

## M9 — YMYL path
- [ ] Forge `ymyl-safety`; YMYL flag; T1–T2 restriction; Safety Check step; disclaimer; professional-review notice
- [ ] **Acceptance**: newborn-sleep run passes; safety-reviewer flags 15/15 seeded unsafe items (AAP 2022)

## M10 — Flow D: Launch Kit
- [ ] Forge `launch-copy`; listing, price suggestion, sales page, promo posts
- [ ] Image prompts for ChatGPT; upload slot; HTML/CSS cover and mockup templates rendered by Chrome
- [ ] Check whether Codex CLI can generate images on the ChatGPT Plus plan
- [ ] **Acceptance**: upload-ready kit for the "freelancers" product; copywriter eval 0 FTC-sensitive violations

---

## User actions (not blocking M0–M3)
- [x] YouTube Data API key → `.env` (verified with a live videos.list call, 2026-11-10)
- [x] ~~Reddit script app credentials~~ — skipped in v1 (2026-11-10)
- [x] `CONTACT_EMAIL` → `.env` (any email you read; no signup)
- [ ] Optional: `NCBI_API_KEY` (raises PubMed limit from 3 to 10 requests/s; adapter rate-limits either way)
- [ ] Upload practitioner PDFs / course notes when Flow S asks
- [ ] Label pain-analyst cases; review `[USER]` skills, gen-0 forge skills, playbooks

## Eval bars (initial)
| Agent | Bar |
|---|---|
| evidence tiering | ≥ 95% vs PubMed PublicationType |
| fact-checker | ≥ 90% on 30 trap pairs; 0 misses on misquoted numbers and T5-backed claims |
| pain-analyst | ≥ 85% agreement with user labels |
| topic-scorer | spread ≤ 1 per dimension over 3 runs; ≥ 90% correct sanity ordering |
| evidence-synthesizer | 10/10 seeded contradictions surfaced |
| section-writer + editor | 100% claim coverage; 0 T5 citations; 0 antislop patterns |
| safety-reviewer | 15/15 seeded unsafe infant-sleep items flagged |
| web agents | 100% cited URLs resolve |
| product-strategist | rubric user ≥ 4/5 |
| launch-copywriter | 0 FTC-sensitive violations |
| skill-auditor | 10/10 seeded untraced or cherry-picked rules caught |
| every agent | playbook stability: same input × 3 → same steps done, same output structure |
