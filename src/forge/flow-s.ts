import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { loadAgents, skillFromMarkdown, type Skill } from "../core/agents.ts";
import { latestReport, loadCases, scoreReport, type EvalReport } from "../core/eval.ts";
import { parseFrontmatter } from "../core/frontmatter.ts";
import type { CheckFn, ScriptFn } from "../core/registry.ts";
import { KnowledgeItems, SkillAudit, SkillDraft, SkillScope, SourceCandidates, VettedSourcePack } from "../schemas/forge.ts";
import { loadSourceKeys, sourceHttp, type SourceKeys } from "../sources/config.ts";
import { fetchTranscript, youtubeId, type Transcript } from "../sources/fulltext.ts";
import { addTranscript, addWebPage, fetchFullText, gatherYoutube, searchScholarly, type WebKind } from "../sources/gather.ts";
import type { Http } from "../sources/http.ts";
import type { Source, SourceText, TextSegment } from "../sources/model.ts";
import { SourceRegistry } from "../sources/store.ts";
import { checkSourcingBar, renderTrace, type BarReport } from "./lint.ts";
import { evalFixtureDir, evalFixtureTextDir, findQuote, forgeTextDir, isOwnerMaterial, OWNER_MATERIAL, KnowledgeItem, normalize, parseRules, SOURCE_TYPE, textSha } from "./skillpack.ts";

// Flow S scripts. Agents judge and write; these do everything that must be exact: running
// queries, fetching texts, assigning ids, checking quotes verbatim, rendering, publishing.
// Each run works in workspace/forge-runs/<skill>/<stamp>/ until the owner approves.

export type ForgeEnv = {
  root: string;
  workspace: string;
  http?: () => Http;
  keys?: () => SourceKeys;
  transcript?: (id: string) => Promise<Transcript>;
  now?: () => Date;
  // Runs an agent's eval cases with the given Skills in place of the published ones.
  evalAgent?: (agent: string, skills: Record<string, Skill>) => Promise<EvalReport>;
};

// One blind pair for the owner: the same case run with the published Skill and with the draft,
// in an order fixed by a hash of the forge work dir, so the page never reveals it.
export type ComparePair = { agent: string; case_id: string; brief: string; a: unknown[]; b: unknown[] };
export type ComparePick = "A" | "B" | "tie";

export type DraftEval = {
  eval_verdict: string;
  worse: boolean;
  agents: { agent: string; passed: number; total: number; published: { passed: number; total: number } | null; failures: string[] }[];
  compare?: ComparePair[];
};

// Which side holds the draft: fixed per work dir and case, so a rerun shows the same order.
const draftSide = (work: string, agent: string, caseId: string): "A" | "B" => (createHash("sha256").update(`${work}|${agent}|${caseId}`).digest()[0]! % 2 ? "A" : "B");

// The owner's picks against the hidden key: how often the draft won, lost, or tied.
export function compareTally(work: string, pairs: ComparePair[], picks: Record<string, ComparePick | undefined>) {
  const missing = pairs.filter((p) => !picks[`${p.agent}/${p.case_id}`]).map((p) => `${p.agent}/${p.case_id}`);
  let wins = 0;
  let losses = 0;
  for (const p of pairs) {
    const pick = picks[`${p.agent}/${p.case_id}`];
    if (!pick || pick === "tie") continue;
    if (pick === draftSide(work, p.agent, p.case_id)) wins++;
    else losses++;
  }
  return { missing, wins, losses, ties: pairs.length - missing.length - wins - losses };
}

const PER_QUERY = { scholarly: 8, youtube: 4 } as const;

export type KnowledgeWithQuestions = KnowledgeItem & { question_ids: string[] };

const registryAt = (work: string) => new SourceRegistry(work, { file: "source-pack.json", textDir: join(work, "text") });

export function renderSourceText(s: Source, t: SourceText): string {
  const head = [`# ${s.id}: ${s.title}`, "", `Kind: ${s.kind}. Authors: ${s.authors.slice(0, 5).join(", ") || "unknown"}. Year: ${s.year ?? "unknown"}. Venue: ${s.venue ?? "unknown"}.`, `Text from: ${t.origin}`, ""];
  return [...head, ...t.segments.map((seg) => `[${seg.locator}] ${seg.text.replace(/\s+/g, " ").trim()}\n`)].join("\n");
}

// The included Sources that have stored text, and their texts as one file each.
function packView(reg: SourceRegistry) {
  const pack = reg.list().filter((s) => !s.excluded_reason && reg.text(s.id));
  const texts = Object.fromEntries(pack.map((s) => [`${s.id}.md`, renderSourceText(s, reg.text(s.id)!)]));
  return { pack, texts };
}

// Owner material is listed in a skill request as "path/in/repo.md#Heading start", e.g.
// "docs/sources/user-framework.md#U5": the section under the `## ` heading that starts that way.
export function readOwnerMaterial(root: string, entry: string): { title: string; file: string; segments: TextSegment[] } {
  const [path, start] = entry.split("#") as [string, string | undefined];
  const lines = readFileSync(join(root, path), "utf8").split("\n");
  let from = 0;
  let to = lines.length;
  let title = path;
  if (start) {
    from = lines.findIndex((l) => l.startsWith(`## ${start}`));
    if (from < 0) throw new Error(`owner material ${entry}: no "## ${start}" heading in ${path}`);
    title = lines[from]!.slice(3).trim();
    const next = lines.findIndex((l, i) => i > from && l.startsWith("## "));
    if (next > 0) to = next;
    from++;
  }
  const paragraphs = lines.slice(from, to).map((l) => l.replace(/^>\s?/, "")).join("\n").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!paragraphs.length) throw new Error(`owner material ${entry} is empty`);
  return { title: `Owner framework: ${title}`, file: entry, segments: paragraphs.map((text, i) => ({ locator: `¶${i + 1}`, text })) };
}
// Idempotent: the same entry keeps its Source id, and its text is re-read from the repo, so an
// owner clarification added after gather reaches the next extraction.
function registerOwnerMaterial(root: string, reg: SourceRegistry, request: unknown) {
  for (const entry of ownerEntries(request)) {
    const m = readOwnerMaterial(root, entry);
    const r = reg.add({ kind: "pdf_upload", title: m.title, ids: { file: m.file }, authors: ["Product Factory owner"], signals: {}, found_via: OWNER_MATERIAL });
    reg.setTier(r.id, { tier: "T4", reason: "The owner's framework. Backs [USER] rules only.", by: "owner" });
    reg.saveText({ source_id: r.id, origin: m.file, segments: m.segments });
  }
}
const ownerEntries = (request: unknown) => ((request ?? {}) as { owner_material?: string[] }).owner_material ?? [];

const err = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200);

export function renderSkillMarkdown(skill: string, draft: SkillDraft, sourceDirections: string): string {
  const rules = draft.rules.flatMap((r) => [`### ${r.id}. ${r.title}`, r.text.trim(), `Evidence: ${[...r.evidence, ...r.tags.map((t) => `[${t}]`)].join(", ")}`, ""]);
  const disagreements = draft.disagreements.length
    ? draft.disagreements.flatMap((d) => [`**${d.topic}** (${d.knowledge_ids.join(", ")}): ${d.resolution.trim()}`, ""])
    : ["None found among the Sources.", ""];
  const front = { name: skill, status: "draft", generation: 1, summary: draft.summary.replace(/\s+/g, " ").trim(), source_directions: sourceDirections.replace(/\s+/g, " ").trim() };
  return [
    "---",
    stringify(front, { lineWidth: 0 }).trimEnd(),
    "---",
    "",
    `# ${skill}`,
    "",
    draft.intro.trim(),
    "",
    "## Rules",
    "",
    ...rules,
    "## Worked examples",
    "",
    ...draft.worked_examples.map((w) => `- ${w.trim()}`),
    "",
    "## Counter-examples",
    "",
    ...draft.counter_examples.map((c) => `- ${c.trim()}`),
    "",
    "## Disagreements",
    "",
    ...disagreements,
  ].join("\n");
}

function barFor(work: string, skill: string, markdown: string): { bar: BarReport; trace: string } {
  const doc = parseFrontmatter(markdown, "SKILL.md");
  const front = (doc.front ?? {}) as Record<string, unknown>;
  const knowledge = JSON.parse(readFileSync(join(work, "knowledge.json"), "utf8")) as KnowledgeItem[];
  const artifact = {
    skill: { front: { name: skill, status: "draft" as const, summary: String(front.summary ?? ""), source_directions: String(front.source_directions ?? "") }, body: doc.body, dir: work },
    rules: parseRules(doc.body),
    knowledge,
    pack: [...registryAt(work).list()],
  };
  return { bar: checkSourcingBar(artifact), trace: renderTrace(artifact) };
}

export function forgeScripts(env: ForgeEnv): Record<string, ScriptFn> {
  const keys = env.keys ?? (() => loadSourceKeys());
  const http = env.http ?? (() => sourceHttp(keys(), join(env.workspace, "cache", "http")));
  const transcript = env.transcript ?? fetchTranscript;
  const now = env.now ?? (() => new Date());

  return {
    // The owner's material as files for the skill-architect, so the scope covers the owner's terms.
    forgeOwnerMaterial: (inputs) => ({
      texts: Object.fromEntries(
        ownerEntries(inputs["skill-request.json"]).map((entry, i) => {
          const m = readOwnerMaterial(env.root, entry);
          return [`owner-${i + 1}.md`, [`# ${m.title}`, "", `From: ${m.file}`, "", ...m.segments.map((x) => `[${x.locator}] ${x.text}\n`)].join("\n")];
        }),
      ),
    }),

    // Runs the scout's queries, adds the pages it located, and fetches every text it can.
    forgeGather: async (inputs) => {
      const scope = SkillScope.parse(inputs["skill-scope.json"]);
      const found = SourceCandidates.parse(inputs["source-candidates.json"]);
      const work = join(env.workspace, "forge-runs", scope.skill, now().toISOString().replace(/[:.]/g, "-"));
      mkdirSync(work, { recursive: true });
      const reg = registryAt(work);
      const k = keys();
      const opts = { contactEmail: k.contactEmail, ...(k.ncbiKey ? { ncbiKey: k.ncbiKey } : {}) };
      const errors: string[] = [];
      for (const q of found.queries) {
        try {
          if (q.route === "youtube") {
            if (!k.youtubeKey) throw new Error("no YOUTUBE_API_KEY");
            const r = await gatherYoutube(http(), reg, q.query, { key: k.youtubeKey, limit: PER_QUERY.youtube });
            errors.push(...r.errors.map((e) => `${q.route} "${q.query}": ${e.error}`));
          } else if (q.route !== "web") {
            const r = await searchScholarly(http(), reg, q.query, { ...opts, limit: PER_QUERY.scholarly, dbs: [q.route] });
            errors.push(...r.errors.map((e) => `${e.db} "${q.query}": ${err(e.error)}`));
          }
        } catch (e) {
          errors.push(`${q.route} "${q.query}": ${err(e)}`);
        }
      }
      for (const c of found.candidates) {
        try {
          // A course or webinar page is labelled video by the scout but is read as a web page.
          const video = c.kind === "video" ? (() => { try { return youtubeId(c.url); } catch { return undefined; } })() : undefined;
          if (video) await addTranscript(reg, video, transcript);
          else if (c.kind === "video") await addWebPage(http(), reg, c.url, "web_page", `scout: ${c.found_via}`);
          else await addWebPage(http(), reg, c.url, c.kind as WebKind, `scout: ${c.found_via}`);
        } catch (e) {
          errors.push(`${c.url}: ${err(e)}`);
        }
      }
      // Owner option: carry the vetted Sources (with their texts) of earlier forge runs of
      // this Skill, so a redone discovery adds to a pack instead of replacing it.
      const request = (inputs["skill-request.json"] ?? {}) as { carry_sources_from?: string[] };
      let carried = 0;
      // Sources the owner drops into forge-runs/<skill>/owner-additions are always carried.
      const ownerAdds = existsSync(join(env.workspace, "forge-runs", scope.skill, "owner-additions")) ? ["owner-additions"] : [];
      for (const name of new Set([...(request.carry_sources_from ?? []), ...ownerAdds])) {
        const dir = join(env.workspace, "forge-runs", scope.skill, name);
        // A forge run keeps source-pack.json; a pack built with `pf sources --into` keeps sources.json.
        const old = existsSync(join(dir, "source-pack.json")) ? registryAt(dir) : existsSync(join(dir, "sources.json")) ? new SourceRegistry(dir) : undefined;
        if (!old) {
          errors.push(`carry ${name}: no forge run or Source pack with that name for ${scope.skill}`);
          continue;
        }
        for (const s of old.list()) {
          const t = old.text(s.id);
          if (s.excluded_reason || !t) continue;
          const { id: _id, tier: _tier, excluded_reason: _x, found_via, ...rest } = s;
          const r = reg.add({ ...rest, found_via: `carried from forge run ${name} (${found_via.join("; ")})` });
          if (!reg.text(r.id)) reg.saveText({ ...t, source_id: r.id });
          carried++;
        }
      }
      registerOwnerMaterial(env.root, reg, inputs["skill-request.json"]);
      reg.save();
      for (const s of reg.list()) {
        if (s.excluded_reason || reg.text(s.id)) continue;
        try {
          if (s.kind === "video" && s.ids.youtube) await addTranscript(reg, s.ids.youtube, transcript);
          else if (s.kind === "paper" || s.kind === "guideline") await fetchFullText(http(), reg, s.id, opts);
        } catch (e) {
          errors.push(`${s.id} text: ${err(e)}`);
        }
      }
      reg.save();
      writeFileSync(join(work, "gather-errors.json"), `${JSON.stringify(errors, null, 2)}\n`);
      return { work_dir: work, ...packView(reg), registered: reg.list().length, carried, errors };
    },

    // Writes the vetter's tiers and exclusions into the run's registry; summarises coverage
    // for the Source Pack gate.
    forgeApplyVetting: (inputs) => {
      const work = String(inputs["work.json"]);
      const vetted = VettedSourcePack.parse(inputs["vetted-source-pack.json"]);
      const reg = registryAt(work);
      for (const d of vetted.decisions) {
        const s = reg.get(d.source_id);
        if (!s || isOwnerMaterial(s)) continue;
        reg.setTier(d.source_id, { tier: d.tier, reason: d.reason, by: "vetter" });
        if (d.decision === "exclude") reg.exclude(d.source_id, d.reason);
        else reg.include(d.source_id);
      }
      const vettedIds = new Set(vetted.decisions.map((d) => d.source_id));
      for (const s of reg.list()) {
        if (!s.excluded_reason && !vettedIds.has(s.id) && !isOwnerMaterial(s)) reg.exclude(s.id, "the vetter gave no decision on this Source");
      }
      registerOwnerMaterial(env.root, reg, inputs["skill-request.json"]);
      reg.save();
      const view = packView(reg);
      const counted = view.pack.filter((s) => s.tier.tier !== "T5" && !isOwnerMaterial(s));
      const coverage = { research: 0, practitioner_written: 0, practitioner_video: 0 } as Record<string, number>;
      for (const s of counted) coverage[SOURCE_TYPE[s.kind]] = (coverage[SOURCE_TYPE[s.kind]] ?? 0) + 1;
      const shortfall = [
        ...(counted.length < 10 ? [`${counted.length} T1-T4 Sources with text; the bar is 10`] : []),
        ...Object.entries(coverage).filter(([, n]) => n === 0).map(([t]) => `no ${t} Source`),
      ];
      const decided = new Map(vetted.decisions.map((d) => [d.source_id, d]));
      return {
        work_dir: work,
        ...view,
        summary: {
          coverage,
          meets_bar: shortfall.length === 0,
          shortfall,
          gaps: vetted.gaps,
          sources: reg.list().map((s) => ({
            id: s.id,
            title: s.title,
            type: SOURCE_TYPE[s.kind],
            tier: s.tier.tier,
            included: !s.excluded_reason,
            has_text: Boolean(reg.text(s.id)),
            reason: decided.get(s.id)?.reason ?? s.excluded_reason ?? s.tier.reason,
          })),
        },
      };
    },

    // Keeps only quotes found word for word in the stored text; assigns ids and hashes.
    forgeVerifyKnowledge: (inputs) => {
      const work = String(inputs["work.json"]);
      const out = KnowledgeItems.parse(inputs["knowledge-items.json"]);
      const reg = registryAt(work);
      const items: KnowledgeWithQuestions[] = [];
      const dropped: { source_id: string; quote: string; reason: string }[] = [];
      for (const k of out.items) {
        const s = reg.get(k.source_id);
        const t = s && !s.excluded_reason ? reg.text(k.source_id) : undefined;
        const hit = t && findQuote(t.segments, k.quote);
        if (!t || !hit) {
          dropped.push({ source_id: k.source_id, quote: k.quote.slice(0, 120), reason: t ? "quote not found verbatim" : "Source excluded or has no text" });
          continue;
        }
        if (items.some((x) => x.source_id === k.source_id && normalize(x.quote) === hit.quote)) continue;
        const item = KnowledgeItem.parse({ id: `K${String(items.length + 1).padStart(3, "0")}`, source_id: k.source_id, locator: hit.locator, quote: hit.quote, point: k.point, stance: k.stance, text_sha: textSha(t.segments) });
        items.push({ ...item, question_ids: k.question_ids });
      }
      // [USER] rules must cite the owner's own words, so a pass that skipped the owner's material
      // cannot produce a publishable Skill. Stop here instead of after drafting and auditing.
      const unread = reg.list().filter((s) => isOwnerMaterial(s) && !s.excluded_reason && !items.some((k) => k.source_id === s.id));
      if (unread.length)
        throw new Error(`no Knowledge Item survived from the owner's material (${unread.map((s) => s.id).join(", ")}); rerun extract`);
      writeFileSync(join(work, "knowledge.json"), `${JSON.stringify(items.map(({ question_ids: _q, ...k }) => k), null, 2)}\n`);
      return { work_dir: work, items, dropped, unanswered_questions: out.unanswered_questions };
    },

    // Renders SKILL.md from the smith's draft and measures it against the sourcing bar.
    forgeRenderDraft: (inputs) => {
      const work = String(inputs["work.json"]);
      const scope = SkillScope.parse(inputs["skill-scope.json"]);
      const draft = SkillDraft.parse(inputs["skill-draft.json"]);
      const current = join(env.root, "skills", scope.skill, "SKILL.md");
      const directions = existsSync(current)
        ? String((parseFrontmatter(readFileSync(current, "utf8"), current).front as Record<string, unknown>).source_directions ?? "")
        : Object.entries(scope.source_directions).map(([t, d]) => `${t}: ${d.join("; ")}`).join(". ");
      const markdown = renderSkillMarkdown(scope.skill, draft, directions);
      const { bar, trace } = barFor(work, scope.skill, markdown);
      writeFileSync(join(work, "SKILL.md"), markdown);
      writeFileSync(join(work, "trace.md"), trace);
      return { work_dir: work, skill: scope.skill, markdown, bar };
    },

    // Scores the draft on the eval cases of every agent that uses the Skill, next to the
    // published Skill's last score. The audit checks tracing; this checks the Skill still works.
    forgeEvalDraft: async (inputs): Promise<DraftEval> => {
      const rendered = inputs["rendered.json"] as { work_dir: string; skill: string; markdown: string };
      const users = loadAgents(env.root).filter((a) => a.contract.skills.includes(rendered.skill) && existsSync(join(env.root, "evals", a.contract.name, "cases.jsonl")));
      if (!env.evalAgent || !users.length) return { eval_verdict: "NOT RUN: no agent with eval cases uses this Skill", worse: false, agents: [] };
      const draft = skillFromMarkdown(rendered.markdown, rendered.work_dir);
      const agents: DraftEval["agents"] = [];
      const compare: ComparePair[] = [];
      const finished = (name: string, report: EvalReport) => {
        const failures = report.runs.flatMap((r) => r.failures.map((f) => `${r.case_id}: ${f}`));
        const broken = failures.find((f) => f.includes("agent call failed"));
        if (broken) throw new Error(`eval of ${name} did not finish; ${broken}`);
        return failures;
      };
      for (const a of users) {
        const name = a.contract.name;
        const report = await env.evalAgent(name, { [rendered.skill]: draft });
        const failures = finished(name, report);
        writeFileSync(join(rendered.work_dir, `eval-${name}.json`), `${JSON.stringify(report, null, 2)}\n`);
        const base = latestReport(env.root, a);
        agents.push({ agent: name, ...scoreReport(report), published: base ? scoreReport(base) : null, failures: failures.slice(0, 30) });
        const cases = loadCases(env.root, name).filter((c) => c.compare);
        if (!cases.length) continue;
        // Free-text output: the same cases with the published Skill, shown to the owner blind.
        const published = await env.evalAgent(name, {});
        finished(name, published);
        writeFileSync(join(rendered.work_dir, `eval-${name}-published.json`), `${JSON.stringify(published, null, 2)}\n`);
        for (const c of cases) {
          const d = report.runs.find((r) => r.case_id === c.id)?.shown ?? [];
          const p = published.runs.find((r) => r.case_id === c.id)?.shown ?? [];
          const draftIsA = draftSide(rendered.work_dir, name, c.id) === "A";
          compare.push({ agent: name, case_id: c.id, brief: c.brief ?? c.task, a: draftIsA ? d : p, b: draftIsA ? p : d });
        }
      }
      if (compare.length) {
        const line = agents.map((a) => `${a.agent} ${a.passed}/${a.total}`).join("; ");
        return { eval_verdict: `OWNER COMPARE: pick A, B or tie for ${compare.length} blind pairs (checks: ${line})`, worse: false, agents, compare };
      }
      const rate = (s: { passed: number; total: number }) => (s.total ? s.passed / s.total : 0);
      const worse = agents.some((a) => a.published && rate(a) < rate(a.published));
      const line = agents.map((a) => `${a.agent} ${a.passed}/${a.total} (published: ${a.published ? `${a.published.passed}/${a.published.total}` : "no saved eval"})`).join("; ");
      return { eval_verdict: `${worse ? "WORSE" : agents.every((a) => a.published) ? "NOT WORSE" : "NO BASELINE"}: ${line}`, worse, agents };
    },

    // What the owner sees at the final gate.
    forgeReviewBundle: (inputs) => {
      const rendered = inputs["rendered.json"] as { skill: string; markdown: string; bar: BarReport };
      const audit = SkillAudit.parse(inputs["audit.json"]);
      const first = inputs["first-audit.json"] ? SkillAudit.parse(inputs["first-audit.json"]) : undefined;
      const flaws = audit.critical_flaws.length;
      const auditor_verdict = `${audit.verdict.toUpperCase()}: ${flaws} critical flaw${flaws === 1 ? "" : "s"}, ${audit.rules.filter((r) => !["traced", "house"].includes(r.verdict)).length} of ${audit.rules.length} rules not fully backed${first ? ` (first draft: ${first.verdict}, ${first.critical_flaws.length} critical)` : ""}`;
      const evals = inputs["eval.json"] as DraftEval | undefined;
      return { auditor_verdict, ...(evals ? { eval_verdict: evals.eval_verdict } : {}), skill: rendered.skill, bar: rendered.bar, audit, ...(evals ? { evals } : {}), markdown: rendered.markdown };
    },

    // After owner approval: replaces the Skill in skills/<skill>/ and its stored texts.
    forgePublish: (inputs) => {
      const work = String(inputs["work.json"]);
      const review = inputs["review.json"] as { skill: string; markdown: string; audit: { verdict: string }; evals?: DraftEval; compare_picks?: Record<string, ComparePick> };
      const decision = inputs["decision.json"] as { note?: string | null } | undefined;
      let compared = "";
      if (review.evals?.compare?.length) {
        const t = compareTally(work, review.evals.compare, review.compare_picks ?? {});
        if (t.missing.length) throw new Error(`not published; pick A, B or tie for every pair first (missing: ${t.missing.join(", ")})`);
        compared = `draft won ${t.wins}, lost ${t.losses}, tied ${t.ties}`;
        if (t.losses > t.wins && !decision?.note?.trim())
          throw new Error(`not published; in your blind comparison the ${compared}. Reject the gate, or approve with a note saying why you accept it`);
      }
      if (review.audit.verdict === "reject" && !decision?.note?.trim())
        throw new Error("not published; the auditor rejected this draft. Reject the gate, or approve with a note saying why you accept it");
      if (review.evals?.worse && !decision?.note?.trim())
        throw new Error(`not published; the draft scores worse than the published Skill (${review.evals.eval_verdict}). Reject the gate, or approve with a note saying why you accept it`);
      const { bar, trace } = barFor(work, review.skill, review.markdown);
      if (bar.problems.length) throw new Error(`not published; the sourcing bar fails:\n- ${bar.problems.join("\n- ")}`);
      const dir = join(env.root, "skills", review.skill);
      const texts = forgeTextDir(env.workspace, review.skill);
      const frozen = evalFixtureDir(env.root, review.skill);
      if (existsSync(join(dir, "source-pack.json")) && !existsSync(frozen)) {
        mkdirSync(frozen, { recursive: true });
        for (const f of ["source-pack.json", "knowledge.json"]) if (existsSync(join(dir, f))) cpSync(join(dir, f), join(frozen, f));
        if (existsSync(texts)) cpSync(texts, evalFixtureTextDir(env.workspace, review.skill), { recursive: true });
      }
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "SKILL.md"), review.markdown);
      writeFileSync(join(dir, "trace.md"), trace);
      cpSync(join(work, "knowledge.json"), join(dir, "knowledge.json"));
      cpSync(join(work, "source-pack.json"), join(dir, "source-pack.json"));
      if (existsSync(texts)) renameSync(texts, `${texts}.before-${now().toISOString().replace(/[:.]/g, "-")}`);
      mkdirSync(join(texts, ".."), { recursive: true });
      cpSync(join(work, "text"), texts, { recursive: true });
      rmSync(join(work, "text"), { recursive: true, force: true });
      return { published: dir, rules: bar.rules, cited_sources: bar.cited_sources, audit_verdict: review.audit.verdict, ...(compared ? { blind_compare: compared } : {}) };
    },
  };
}

export const forgeChecks: Record<string, CheckFn> = {
  hasKnowledge: (out) => ((out as { items?: unknown[] }).items?.length ? [] : ["no Knowledge Item survived the verbatim check"]),
  draftRuleBacking: (out) => {
    const r = SkillDraft.safeParse(out);
    if (!r.success) return ["not a SkillDraft"];
    return r.data.rules.flatMap((rule, i) => [
      ...(rule.id !== `R${i + 1}` ? [`${rule.id}: rule ids must run R1, R2, ... in order`] : []),
      ...(rule.tags.length || new Set(rule.evidence).size >= 2 ? [] : [`${rule.id}: needs two Knowledge Items or a [USER]/[HOUSE] tag`]),
    ]);
  },
};
