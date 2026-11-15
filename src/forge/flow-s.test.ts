import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentInvoker, AgentRequest, AgentResponse } from "../core/agent-call.ts";
import { loadAgent, loadSkills } from "../core/agents.ts";
import { decideGate, resumeRun, startRun, type RunnerDeps } from "../core/runner.ts";
import { RunStore } from "../core/state.ts";
import { OUTPUT_SCHEMAS } from "../schemas/registry.ts";
import type { Http } from "../sources/http.ts";
import type { EvalReport } from "../core/eval.ts";
import { SourceRegistry } from "../sources/store.ts";
import { compareTally } from "./flow-s.ts";
import { forgeChecks, forgeScripts, type DraftEval } from "./flow-s.ts";
import { forgeInputResolver } from "./evals.ts";
import { checkSourcingBar, loadArtifact } from "./lint.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const SKILL = "pilot-skill";

// Ten Sources: four papers, three practitioner pages, three videos; each says two things.
const pages = Array.from({ length: 7 }, (_, i) => ({
  url: `https://example.org/source-${i + 1}`,
  kind: i < 4 ? ("paper" as const) : ("web_page" as const),
  claims: [`Finding ${i + 1}A: a written scope reduces disputes between freelancers and clients in study ${i + 1}.`, `Finding ${i + 1}B: deposits paid up front protect a freelancer's cash flow according to source ${i + 1}.`],
}));
const videos = ["vid00000001", "vid00000002", "vid00000003"].map((id, i) => ({
  id,
  claims: [`so in my practice number ${i + 8} the scope document is what saves you from arguments later on`, `and i always take a deposit first number ${i + 8} because it keeps the cash coming in`],
}));
const html = (title: string, claims: string[]) =>
  `<html><head><title>${title}</title></head><body><article><h1>${title}</h1>${claims.map((c) => `<p>${c} ${"Context sentence that keeps this paragraph long enough to read as an article. ".repeat(3)}</p>`).join("")}</article></body></html>`;

const http: Http = {
  get: async (url) => {
    const p = pages.find((x) => x.url === url);
    if (!p) return { status: 404, contentType: "text/html", body: Buffer.from("") };
    return { status: 200, contentType: "text/html", body: Buffer.from(html(`Source ${p.url.slice(-1)} on scope and deposits`, p.claims)) };
  },
};
const transcript = async (id: string) => {
  const v = videos.find((x) => x.id === id)!;
  return { video_id: id, title: `Practitioner talk ${id}`, channel: "Practitioner channel", language: "en", automatic: true, segments: v.claims.map((text, i) => ({ locator: `0${i}:00`, text })) };
};

let tmp: string;
let root: string;
let workspace: string;
let script: AgentResponse[];
let calls: AgentRequest[];
const invoke: AgentInvoker = async (req) => {
  calls.push(req);
  const next = script.shift();
  if (!next) throw new Error("no scripted agent response left");
  return next;
};
const ok = (agent: string, result: unknown): AgentResponse => ({
  kind: "ok",
  output: { status: "ok", playbook_trace: loadAgent(root, agent).playbook.front.mandatory_steps.map((step) => ({ step, status: "done", evidence_ids: [] })), result },
});

function deps(): RunnerDeps {
  const scripts = forgeScripts({ root, workspace, http: () => http, keys: () => ({ contactEmail: "test@example.org" }), transcript, now: () => new Date("2026-11-10T00:00:00Z") });
  return { root, workspace, registry: { schemas: OUTPUT_SCHEMAS, scripts, checks: forgeChecks }, invokeAgent: invoke };
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "pf-flow-s-"));
  root = join(tmp, "root");
  workspace = join(tmp, "workspace");
  for (const d of ["agents", "skills", "flows"]) cpSync(join(repo, d), join(root, d), { recursive: true });
  mkdirSync(workspace);
  script = [];
  calls = [];
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const scope = {
  skill: SKILL,
  key_question: "How does a solo freelancer protect a project from scope disputes and late payment?",
  task: "Setting project terms before work starts",
  performers: "Solo freelancers in their first years",
  setting: "Remote client work with no legal team",
  existing_material: [],
  practitioner_questions: ["What goes in a scope document?", "When to ask for a deposit?", "What cues signal scope creep?", "What is a good deposit size?", "What do novices get wrong?"].map((question, i) => ({ id: `Q${i + 1}`, kind: "decision", question })),
  out_of_scope: ["Tax"],
  source_directions: { research: ["contract studies"], practitioner_written: ["freelancer guides"], practitioner_video: ["freelancer channels"] },
};

const OWNER_SAYS = "Sell the fix for a worsening problem, never a pleasure.";

describe("Flow S", () => {
  it("forges a Skill end to end and publishes it only after the owner approves", async () => {
    const d = deps();
    mkdirSync(join(root, "docs", "sources"), { recursive: true });
    writeFileSync(join(root, "docs", "sources", "owner.md"), `# Notes\n\n## U4 Other\n\n> not this section\n\n## U5 Terms\n\n> ${OWNER_SAYS}\n> on two lines\n\n> A second paragraph.\n\n## U6 Later\n\n> nor this\n`);
    const runId = startRun(join(root, "flows", "flow-s.yaml"), { skill: SKILL, purpose: "test", owner_material: ["docs/sources/owner.md#U5"] }, d);
    const store = RunStore.open(workspace, runId);

    script = [ok("skill-architect", scope)];
    expect(await resumeRun(runId, d)).toBe("waiting_for_gate");
    const shown = readFileSync(join(store.stepDir("scope"), "owner-material", "owner-1.md"), "utf8");
    expect(shown).toContain(`[¶1] ${OWNER_SAYS} on two lines`);
    expect(shown).not.toMatch(/not this|nor this/);
    decideGate(d, runId, "approve-scope", { approve: true });

    const candidates = {
      queries: [],
      candidates: [
        ...pages.map((p) => ({ title: p.url, url: p.url, kind: p.kind, publisher: null, found_via: "web search", question_ids: ["Q1"], why: "on topic" })),
        ...videos.map((v) => ({ title: v.id, url: `https://www.youtube.com/watch?v=${v.id}`, kind: "video", publisher: null, found_via: "youtube", question_ids: ["Q2"], why: "practitioner" })),
        { title: "dead link", url: "https://example.org/missing", kind: "web_page", publisher: null, found_via: "web search", question_ids: ["Q1"], why: "x" },
      ],
      owner_requests: [],
      gaps: [],
    };
    script = [ok("source-scout", candidates)];
    const ids = Array.from({ length: 10 }, (_, i) => `S${String(i + 1).padStart(3, "0")}`);
    const vetted = { decisions: ids.map((source_id, i) => ({ source_id, decision: "include", tier: i < 4 ? "T3" : "T4", who: "author", lateral_check: "ok", conflicts: null, recency: null, reason: "credible on this topic" })), gaps: [] };
    // The vetter does not get to exclude or re-tier the owner's own framework.
    vetted.decisions.push({ ...vetted.decisions[0]!, source_id: "S011", decision: "exclude", tier: "T5" });
    script.push(ok("source-vetter", vetted));
    expect(await resumeRun(runId, d)).toBe("waiting_for_gate");
    const gather = store.output("gather") as { pack: unknown[]; texts: Record<string, string>; errors: string[] };
    expect(gather.pack).toHaveLength(11);
    expect(gather.texts["S008.md"]).toMatch(/\[00:00\] so in my practice/);
    expect(gather.errors.join()).toMatch(/missing.*404/);
    expect(store.output("apply-vetting")).toMatchObject({ summary: { meets_bar: true, coverage: { research: 4, practitioner_written: 3, practitioner_video: 3 } } });
    expect((store.output("apply-vetting") as { pack: { id: string; tier: { tier: string; by: string } }[] }).pack.find((x) => x.id === "S011")!.tier).toMatchObject({ tier: "T4", by: "owner" });
    decideGate(d, runId, "approve-pack", { approve: true });

    const claims = [...pages.map((p) => p.claims), ...videos.map((v) => v.claims)];
    const extracted = {
      items: [
        ...claims.flatMap((pair, i) => pair.map((quote) => ({ source_id: ids[i], locator: "?", quote, point: "p", stance: "supports", question_ids: ["Q1"] }))),
        { source_id: "S011", locator: "?", quote: OWNER_SAYS, point: "p", stance: "supports", question_ids: ["Q1"] },
        { source_id: "S001", locator: "p.1", quote: "A sentence that no Source ever contained, invented by the model.", point: "p", stance: "supports", question_ids: ["Q1"] },
      ],
      unanswered_questions: ["Q4"],
    };
    const k = (n: number) => `K${String(n).padStart(3, "0")}`;
    const draft = {
      summary: "Protecting freelance projects with scope documents and deposits",
      intro: "How freelancers set terms before work starts.",
      rules: [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `R${i + 1}`, title: `Rule ${i + 1}`, text: "Do the thing.", evidence: [k(4 * i + 1), k(4 * i + 3)], tags: [] as string[] })),
        { id: "R6", title: "The owner's rule", text: "Do it the owner's way.", evidence: [k(21)], tags: ["USER"] },
      ],
      worked_examples: ["A deposit before starting (R2)."],
      counter_examples: ["Starting on a handshake (R1)."],
      disagreements: [],
      unanswered_questions: ["Q4"],
    };
    const audit = { rules: draft.rules.map((r) => ({ rule_id: r.id, verdict: "traced", knowledge_ids: r.evidence, reason: "quotes support it" })), critical_flaws: [], weaknesses: [], verdict: "pass" };
    const firstAudit = { ...audit, critical_flaws: [{ rule_id: "R1", flaw: "overstated", fix: "say usually" }], verdict: "reject" };
    const revised = { ...draft, rules: draft.rules.map((r, i) => (i === 0 ? { ...r, text: "Usually do the thing." } : r)) };
    script = [ok("knowledge-extractor", extracted), ok("skill-smith", draft), ok("skill-auditor", firstAudit), ok("skill-smith", revised), ok("skill-auditor", audit)];
    const state = await resumeRun(runId, d);
    expect(store.run().error ?? state).toBe("waiting_for_gate");

    const verified = store.output("verify-quotes") as { items: { id: string; locator: string }[]; dropped: { reason: string }[] };
    expect(verified.items).toHaveLength(21);
    expect(verified.items[0]!.locator).toMatch(/^¶/);
    expect(verified.dropped).toEqual([expect.objectContaining({ reason: "quote not found verbatim" })]);
    const bundle = store.output("review-bundle") as { auditor_verdict: string; eval_verdict: string; markdown: string; bar: { problems: string[]; cited_sources: number } };
    expect(bundle.bar.problems).toEqual([]);
    expect(bundle.bar.cited_sources).toBe(10);
    expect(bundle.markdown).toContain("Evidence: K021, [USER]");
    expect(bundle.eval_verdict).toMatch(/^NOT RUN/);
    expect(bundle.auditor_verdict).toBe("PASS: 0 critical flaws, 0 of 6 rules not fully backed (first draft: reject, 1 critical)");
    expect(bundle.markdown).toContain("### R1. Rule 1\nUsually do the thing.\nEvidence: K001, K003");
    expect(readFileSync(join(store.stepDir("revise"), "skill-audit.json"), "utf8")).toContain("say usually");
    expect(existsSync(join(root, "skills", SKILL))).toBe(false);
    expect(calls.find((c) => c.agent.contract.name === "skill-auditor")!.stepDir).toBeTruthy();
    expect(readFileSync(join(store.stepDir("audit"), "source-texts", "S001.md"), "utf8")).toContain("Finding 1A");

    // An earlier generation is already published; eval cases name its Sources by id.
    const old = JSON.parse(readFileSync(join(repo, "skills", "evidence-tiers", "source-pack.json"), "utf8"))[0] as { id: string; title: string };
    mkdirSync(join(root, "skills", SKILL));
    writeFileSync(join(root, "skills", SKILL, "source-pack.json"), JSON.stringify([old]));
    writeFileSync(join(root, "skills", SKILL, "SKILL.md"), readFileSync(join(repo, "skills", "evidence-tiers", "SKILL.md"), "utf8").replace("name: evidence-tiers", `name: ${SKILL}`));
    mkdirSync(join(workspace, "forge", SKILL, "text"), { recursive: true });
    writeFileSync(join(workspace, "forge", SKILL, "text", "old.json"), "{}");

    decideGate(d, runId, "review", { approve: true });
    expect(await resumeRun(runId, d)).toBe("done");
    const fromEvals = forgeInputResolver(root, workspace)({ $pack: { skill: SKILL, ids: [old.id] } }) as { title: string }[];
    expect(fromEvals[0]!.title).toBe(old.title);
    expect(JSON.parse(readFileSync(join(root, "skills", SKILL, "source-pack.json"), "utf8"))[0].title).not.toBe(old.title);
    expect(existsSync(join(workspace, "eval-fixtures", SKILL, "text", "old.json"))).toBe(true);
    const skill = loadSkills(root).get(SKILL)!;
    expect(skill.front).toMatchObject({ status: "draft", generation: 1 });
    expect(checkSourcingBar(loadArtifact(skill)).problems).toEqual([]);
    expect(existsSync(join(workspace, "forge", SKILL, "text", "S010.json"))).toBe(true);
  });

  it("refuses to publish a draft that fails the sourcing bar", () => {
    const work = join(workspace, "forge-runs", SKILL, "w");
    mkdirSync(work, { recursive: true });
    cpSync(join(repo, "skills", "evidence-tiers", "source-pack.json"), join(work, "source-pack.json"));
    cpSync(join(repo, "skills", "evidence-tiers", "knowledge.json"), join(work, "knowledge.json"));
    const markdown = "---\nname: x\nstatus: draft\nsummary: s\nsource_directions: d\n---\n\n## Rules\n\n### R1. Thin\nEvidence: K001\n";
    const publish = deps().registry.scripts.forgePublish!;
    expect(() => publish({ "work.json": work, "review.json": { skill: SKILL, markdown, audit: { verdict: "pass" } } })).toThrow(/sourcing bar fails/);
    expect(existsSync(join(root, "skills", SKILL))).toBe(false);
  });

  it("refuses to publish a draft the auditor rejected unless the owner's approval carries a note", () => {
    const publish = deps().registry.scripts.forgePublish!;
    const review = { skill: SKILL, markdown: "x", audit: { verdict: "reject" } };
    expect(() => publish({ "work.json": "w", "review.json": review, "decision.json": { approved: review, edited: false, note: null } })).toThrow(/auditor rejected/);
  });
});

describe("forgeEvalDraft", () => {
  const run = (case_id: string, failures: string[]) => ({ case_id, repeat: 1, pass: !failures.length, failures, steps_done: [], result_keys: [], observed: [[], [], [], []] });
  const report = (failures: string[]): EvalReport => ({ agent: "source-vetter", model: "m", started_at: "2026-11-10T00:00:00.000Z", hashes: {}, cases: 1, runs: [run("c1", failures)], pass_rate: failures.length ? 0 : 1, stable: {} });
  const markdown = () => readFileSync(join(root, "skills", "evidence-tiers", "SKILL.md"), "utf8").replace("## ", "A draft-only sentence.\n\n## ");
  const evalDraft = (evalAgent: (agent: string) => Promise<EvalReport>, seen: string[] = []) =>
    forgeScripts({ root, workspace, evalAgent: (agent, skills) => (seen.push(skills["evidence-tiers"]!.body), evalAgent(agent)) }).forgeEvalDraft!({ "rendered.json": { work_dir: workspace, skill: "evidence-tiers", markdown: markdown() } }) as Promise<DraftEval>;

  beforeEach(() => {
    mkdirSync(join(root, "evals", "source-vetter"), { recursive: true });
    writeFileSync(join(root, "evals", "source-vetter", "cases.jsonl"), "");
  });

  it("scores the draft Skill on the agents that use it and marks it worse than the published score", async () => {
    const { contentHashes, saveReport } = await import("../core/eval.ts");
    saveReport(root, { ...report([]), hashes: contentHashes(root, loadAgent(root, "source-vetter")) });
    const seen: string[] = [];
    const out = await evalDraft(async () => report(["tier equals T1: got T3", "tier equals T2: got T3"]), seen);
    expect(seen[0]).toContain("A draft-only sentence.");
    expect(out.agents).toEqual([expect.objectContaining({ agent: "source-vetter", passed: 2, total: 4, published: { passed: 4, total: 4 } })]);
    expect(out).toMatchObject({ worse: true, eval_verdict: "WORSE: source-vetter 2/4 (published: 4/4)" });

    const review = { skill: "evidence-tiers", markdown: "x", audit: { verdict: "pass" }, evals: out };
    const publish = forgeScripts({ root, workspace }).forgePublish!;
    expect(() => publish({ "work.json": "w", "review.json": review, "decision.json": { approved: review, edited: false, note: null } })).toThrow(/scores worse than the published Skill/);
  });

  it("reports no baseline when the published Skill has no saved eval, and fails when an agent call did not finish", async () => {
    expect(await evalDraft(async () => report([]))).toMatchObject({ worse: false, eval_verdict: "NO BASELINE: source-vetter 4/4 (published: no saved eval)" });
    await expect(evalDraft(async () => report(["agent call failed: usage limit"]))).rejects.toThrow(/did not finish/);
  });
});

describe("forgeGather carry_sources_from", () => {
  it("carries the vetted Sources and texts of an earlier forge run into a new pack", async () => {
    let t = 0;
    const env = { root, workspace, http: () => http, keys: () => ({ contactEmail: "test@example.org" }), transcript, now: () => new Date(Date.UTC(2026, 10, 10, 0, 0, t++)) };
    const g = forgeScripts(env).forgeGather!;
    const cand = (urls: string[]) => ({ queries: [], candidates: urls.map((url) => ({ title: url, url, kind: "web_page", publisher: null, found_via: "web", question_ids: ["Q1"], why: "x" })), owner_requests: [], gaps: [] });
    const first = (await g({ "skill-scope.json": scope, "source-candidates.json": cand([pages[0]!.url, pages[1]!.url]) })) as { work_dir: string };
    const dec = (source_id: string, decision: string, reason: string) => ({ source_id, decision, tier: "T4", who: "x", lateral_check: "x", conflicts: null, recency: null, reason });
    const applied = forgeScripts(env).forgeApplyVetting!({ "work.json": first.work_dir, "vetted-source-pack.json": { decisions: [dec("S002", "exclude", "off topic")], gaps: [] } }) as { summary: { sources: { id: string; included: boolean }[] } };
    expect(applied.summary.sources.find((s) => s.id === "S001")!.included).toBe(false);
    forgeScripts(env).forgeApplyVetting!({ "work.json": first.work_dir, "vetted-source-pack.json": { decisions: [dec("S001", "include", "on topic"), dec("S002", "exclude", "off topic")], gaps: [] } });
    const name = first.work_dir.split("/").pop()!;
    const second = (await g({ "skill-request.json": { carry_sources_from: [name, "missing-run"] }, "skill-scope.json": scope, "source-candidates.json": cand([pages[2]!.url, pages[0]!.url]) })) as {
      pack: { title: string; found_via: string[] }[];
      texts: Record<string, string>;
      carried: number;
      errors: string[];
    };
    expect(second.carried).toBe(1);
    expect(second.pack).toHaveLength(2);
    expect(second.pack.find((s) => s.title.includes("Source 1"))!.found_via.join()).toMatch(/carried from forge run/);
    expect(Object.keys(second.texts)).toHaveLength(2);
    expect(second.errors.join()).toMatch(/carry missing-run: no forge run/);
  });

  it("carries a pack the owner built with pf sources --into, adding its text to the matching Source", async () => {
    const env = { root, workspace, http: () => http, keys: () => ({ contactEmail: "test@example.org" }), transcript, now: () => new Date(Date.UTC(2026, 10, 10)) };
    const staged = new SourceRegistry(join(workspace, "forge-runs", scope.skill, "owner-additions"));
    const { id } = staged.add({ kind: "paper", title: "Long tail paper", ids: { doi: "10.1/lt" }, authors: [], signals: {}, found_via: "upload:lt.pdf" });
    staged.saveText({ source_id: id, origin: "uploaded file lt.pdf", segments: [{ locator: "p.1", text: "Niche products gain share as search costs fall." }] });
    staged.save();
    const out = (await forgeScripts(env).forgeGather!({ "skill-request.json": { carry_sources_from: ["owner-additions"] }, "skill-scope.json": scope, "source-candidates.json": { queries: [], candidates: [], owner_requests: [], gaps: [] } })) as { carried: number; texts: Record<string, string>; errors: string[] };
    expect(out.carried).toBe(1);
    expect(Object.values(out.texts).join()).toContain("search costs fall");
  });
});

describe("owner material", () => {
  it("re-reads the owner's text at apply-vetting, keeping the Source id", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pf-owner-"));
    try {
      mkdirSync(join(dir, "docs"), { recursive: true });
      const file = join(dir, "docs", "owner.md");
      writeFileSync(file, "## U5 Terms\n\nOld wording.\n");
      const work = join(dir, "work");
      mkdirSync(work);
      writeFileSync(join(work, "source-pack.json"), "[]\n");
      const scripts = forgeScripts({ root: dir, workspace: dir });
      const request = { owner_material: ["docs/owner.md#U5"] };
      const vetted = { decisions: [], gaps: [] };
      const first = (await scripts.forgeApplyVetting!({ "skill-request.json": request, "work.json": work, "vetted-source-pack.json": vetted })) as { texts: Record<string, string> };
      expect(Object.values(first.texts).join()).toContain("Old wording.");

      writeFileSync(file, "## U5 Terms\n\nOld wording.\n\nClarified: worsening means it gets worse if left alone.\n");
      const second = (await scripts.forgeApplyVetting!({ "skill-request.json": request, "work.json": work, "vetted-source-pack.json": vetted })) as { texts: Record<string, string>; pack: { id: string }[] };
      expect(Object.keys(second.texts)).toEqual(Object.keys(first.texts));
      expect(Object.values(second.texts).join()).toContain("gets worse if left alone");
      expect(second.pack).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stops at verify-quotes when no item came from the owner's material", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pf-owner-"));
    try {
      mkdirSync(join(dir, "docs"), { recursive: true });
      writeFileSync(join(dir, "docs", "owner.md"), "## U5 Terms\n\nA struggle in the person's day is pain.\n");
      const work = join(dir, "work");
      mkdirSync(work);
      writeFileSync(join(work, "source-pack.json"), "[]\n");
      const scripts = forgeScripts({ root: dir, workspace: dir });
      await scripts.forgeApplyVetting!({ "skill-request.json": { owner_material: ["docs/owner.md#U5"] }, "work.json": work, "vetted-source-pack.json": { decisions: [], gaps: [] } });
      const verify = (items: unknown[]) => scripts.forgeVerifyKnowledge!({ "work.json": work, "knowledge-items.json": { items, unanswered_questions: [] } });
      expect(() => verify([])).toThrow(/owner's material \(S001\)/);
      const owner = { source_id: "S001", locator: "?", quote: "A struggle in the person's day is pain.", point: "p", stance: "supports", question_ids: ["Q1"] };
      expect(verify([owner])).toMatchObject({ items: [{ id: "K001", source_id: "S001" }] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("blind comparison", () => {
  const pairs = [1, 2, 3, 4].map((n) => ({ agent: "g", case_id: `c${n}`, brief: "b", a: [], b: [] }));
  it("needs a pick for every pair", () => {
    expect(compareTally("/w", pairs, { "g/c1": "A" }).missing).toEqual(["g/c2", "g/c3", "g/c4"]);
  });
  it("counts the draft's wins against the hidden key, whatever side it sat on", () => {
    const all = (pick: "A" | "B") => Object.fromEntries(pairs.map((p) => [`g/${p.case_id}`, pick]));
    const a = compareTally("/w", pairs, all("A"));
    const b = compareTally("/w", pairs, all("B"));
    expect(a.wins + a.losses).toBe(4);
    expect(a.wins).toBe(b.losses);
    expect(compareTally("/w", pairs, Object.fromEntries(pairs.map((p) => [`g/${p.case_id}`, "tie"])))).toMatchObject({ ties: 4, wins: 0, losses: 0 });
  });
});
