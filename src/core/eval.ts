import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { AgentInvoker } from "./agent-call.ts";
import { loadAgent, loadSkills, MODEL_IDS, type Agent, type Skill } from "./agents.ts";
import { toClaudeJsonSchema } from "./claude-call.ts";
import { materializeInputs } from "./runner.ts";
import { missingMandatorySteps, parseEnvelope, wireEnvelope } from "../schemas/envelope.ts";

// Agent evals: evals/<agent>/cases.jsonl, one case per line. A case gives the agent's input
// files and expectations about its result. Inputs may point at repo files or stored Source
// texts instead of embedding them, so copyrighted text never lands in git.

const Op = z.enum(["equals", "not_equals", "in", "matches", "min_items", "max_items", "includes", "some", "check"]);
export const Expectation = z.strictObject({
  path: z.string(),
  op: Op,
  value: z.unknown(),
  why: z.string().min(1).describe("Where the expected answer comes from (a Source, a label, a seeded flaw)."),
  // Set when the owner confirmed or changed this expectation on the labelling screen.
  labelled_by: z.literal("owner").optional(),
  // The answers the owner picks from on the labelling screen; the value must be one of them.
  choices: z.array(z.unknown()).min(2).optional(),
});
export const EvalCase = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  task: z.string().min(1),
  // What the owner reads before labelling: the input in a sentence or two.
  brief: z.string().min(1).optional(),
  // For output no expectation can judge (free text): the part of the result the owner compares
  // blind, draft against published, at the Skill review gate.
  compare: z.strictObject({ show: z.string().min(1), max: z.number().int().min(1).max(20).default(6) }).optional(),
  inputs: z.record(z.string(), z.unknown()),
  expect: z.array(Expectation).min(1),
  // Scores that must agree across repeats: each path selects one number, and its range over
  // the repeats may not exceed max (e.g. topic-scorer: same input x 3, spread <= 1).
  spread: z.strictObject({ paths: z.array(z.string()).min(1), max: z.number().min(0) }).optional(),
});
export type EvalCase = z.infer<typeof EvalCase>;
export type Expectation = z.infer<typeof Expectation>;

// Named checks for what plain ops cannot say. They see the result and the resolved inputs.
export type EvalCheck = (result: unknown, inputs: Record<string, unknown>, value: unknown) => string[];

// --- input references -----------------------------------------------------------------
export type InputResolver = (value: unknown) => unknown;

export function resolveInputs(inputs: Record<string, unknown>, resolve: InputResolver): Record<string, unknown> {
  return Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, resolve(v)]));
}

// --- paths ------------------------------------------------------------------------------
// `a.b`, `list[2]`, `list[*]` (every element), `list[key=value]` (the element whose key equals value).
export function select(value: unknown, path: string): unknown[] {
  let current: unknown[] = [value];
  if (!path) return current;
  for (const part of path.split(".")) {
    const m = /^([^[\]]*)(?:\[([^\]]+)\])?$/.exec(part);
    if (!m) throw new Error(`bad path segment '${part}'`);
    const [, key, index] = m;
    const next: unknown[] = [];
    for (const v of current) {
      const base = key ? (v !== null && typeof v === "object" ? (v as Record<string, unknown>)[key] : undefined) : v;
      if (index === undefined) next.push(base);
      else if (!Array.isArray(base)) next.push(undefined);
      else if (index === "*") next.push(...base);
      else if (/^\d+$/.test(index)) next.push(base[Number(index)]);
      else {
        const [k, want] = index.split("=") as [string, string];
        next.push(base.find((x) => x !== null && typeof x === "object" && String((x as Record<string, unknown>)[k]) === want));
      }
    }
    current = next;
  }
  return current;
}

const show = (v: unknown) => (typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v) ?? "undefined");

export function checkExpectation(result: unknown, inputs: Record<string, unknown>, e: Expectation, checks: Record<string, EvalCheck>): string[] {
  if (e.op === "check") {
    const fn = checks[String(e.path)];
    if (!fn) return [`unknown check '${e.path}'`];
    return fn(result, inputs, e.value).map((m) => `${e.path}: ${m}`);
  }
  const found = select(result, e.path);
  const fail = (got: unknown) => [`${e.path} ${e.op} ${show(e.value)}: got ${show(got)}`];
  // `some`: at least one selected value equals the expected one.
  if (e.op === "some") return found.some((got) => JSON.stringify(got) === JSON.stringify(e.value)) ? [] : fail(found);
  return found.flatMap((got) => {
    switch (e.op) {
      case "equals":
        return JSON.stringify(got) === JSON.stringify(e.value) ? [] : fail(got);
      case "not_equals":
        return JSON.stringify(got) !== JSON.stringify(e.value) ? [] : fail(got);
      case "in":
        return Array.isArray(e.value) && e.value.some((x) => JSON.stringify(x) === JSON.stringify(got)) ? [] : fail(got);
      case "matches":
        return typeof got === "string" && new RegExp(String(e.value), "i").test(got) ? [] : fail(got);
      case "min_items":
        return Array.isArray(got) && got.length >= Number(e.value) ? [] : fail(Array.isArray(got) ? `${got.length} items` : got);
      case "max_items":
        return Array.isArray(got) && got.length <= Number(e.value) ? [] : fail(Array.isArray(got) ? `${got.length} items` : got);
      case "includes":
        return Array.isArray(got) && got.some((x) => JSON.stringify(x) === JSON.stringify(e.value)) ? [] : fail(got);
    }
    return [];
  });
}

// --- running ----------------------------------------------------------------------------
// `observed` holds what each expectation's path selected, so the owner can label from it.
export type CaseRun = { case_id: string; repeat: number; pass: boolean; failures: string[]; steps_done: string[]; result_keys: string[]; observed: unknown[][]; shown?: unknown[]; spread_values?: unknown[] };
export type EvalReport = {
  agent: string;
  model: string;
  started_at: string;
  hashes: Record<string, string>;
  cases: number;
  runs: CaseRun[];
  pass_rate: number;
  stable: Record<string, boolean>;
  // Per case with a spread rule: the widest range seen and the paths over the limit.
  spread?: Record<string, { widest: number; over: string[] }>;
};

const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex").slice(0, 12);

export function contentHashes(root: string, agent: Agent): Record<string, string> {
  const h: Record<string, string> = {};
  for (const f of ["agent.md", "playbook.md"]) h[`agents/${agent.contract.name}/${f}`] = sha(join(agent.dir, f));
  for (const s of agent.contract.skills) h[`skills/${s}/SKILL.md`] = sha(join(root, "skills", s, "SKILL.md"));
  return h;
}

export function loadCases(root: string, agent: string): EvalCase[] {
  const f = join(root, "evals", agent, "cases.jsonl");
  if (!existsSync(f)) throw new Error(`no eval cases at ${f}`);
  return readFileSync(f, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l, i) => {
      const r = EvalCase.safeParse(JSON.parse(l));
      if (!r.success) throw new Error(`${f}:${i + 1}: ${z.prettifyError(r.error)}`);
      return r.data;
    });
}

export type EvalDeps = {
  root: string;
  workspace: string;
  invokeAgent: AgentInvoker;
  schemas: Record<string, z.ZodType | null>;
  resolveInput: InputResolver;
  checks: Record<string, EvalCheck>;
  now?: () => Date;
};

// `skills` replaces published Skills by name for this run, so a draft can be scored before it is published.
export async function runEval(agentName: string, deps: EvalDeps, opts: { caseId?: string; repeat?: number; skills?: Record<string, Skill> } = {}): Promise<EvalReport> {
  const agent = loadAgent(deps.root, agentName);
  const skills = loadSkills(deps.root);
  const schema = deps.schemas[agent.contract.output_schema];
  if (!schema) throw new Error(`${agentName}: output schema ${agent.contract.output_schema} is not defined`);
  const cases = loadCases(deps.root, agentName).filter((c) => !opts.caseId || c.id === opts.caseId);
  if (!cases.length) throw new Error(`no case ${opts.caseId ?? ""} for ${agentName}`);
  const declared = [...agent.contract.inputs].sort().join(",");
  for (const c of cases) {
    const given = Object.keys(c.inputs).sort().join(",");
    if (given !== declared) throw new Error(`case ${c.id}: inputs {${given}} do not match ${agentName} contract {${declared}}`);
  }
  const started = (deps.now ?? (() => new Date()))();
  const stamp = started.toISOString().replace(/[:.]/g, "-");
  const runs: CaseRun[] = [];
  const repeat = opts.repeat ?? 1;
  for (const c of cases) {
    const inputs = resolveInputs(c.inputs, deps.resolveInput);
    for (let n = 1; n <= repeat; n++) {
      const dir = join(deps.workspace, "evals", agentName, stamp, `${c.id}-${n}`);
      mkdirSync(dir, { recursive: true });
      materializeInputs(dir, inputs);
      const response = await deps.invokeAgent({
        agent,
        skills: agent.contract.skills.map((s) => opts.skills?.[s] ?? skills.get(s)!),
        task: `${c.task}\n\nInput files in your working directory: ${Object.keys(inputs).join(", ")}.`,
        stepDir: dir,
        attempt: 1,
        jsonSchema: toClaudeJsonSchema(wireEnvelope(schema)),
      });
      const run: CaseRun = { case_id: c.id, repeat: n, pass: false, failures: [], steps_done: [], result_keys: [], observed: c.expect.map(() => []) };
      if (response.kind !== "ok") run.failures.push(`agent call failed: ${response.message}`);
      else {
        writeFileSync(join(dir, "output.json"), `${JSON.stringify(response.output, null, 2)}\n`);
        const parsed = parseEnvelope(schema, response.output);
        if (!parsed.success) run.failures.push(...parsed.error.issues.map((i) => `schema: ${i.path.join(".") || "(root)"}: ${i.message}`));
        else if (parsed.data.status === "blocked") run.failures.push(`blocked: ${parsed.data.blocked_reason}`);
        else {
          const env = parsed.data;
          run.steps_done = env.playbook_trace.filter((s) => s.status === "done").map((s) => s.step);
          run.result_keys = Object.keys((env.result ?? {}) as object).sort();
          run.failures.push(...missingMandatorySteps(env.playbook_trace, agent.playbook.front.mandatory_steps).map((s) => `mandatory step ${s} not done`));
          for (const e of c.expect) run.failures.push(...checkExpectation(env.result, inputs, e, deps.checks));
          run.observed = c.expect.map((e) => (e.op === "check" ? [] : select(env.result, e.path)));
          if (c.spread) run.spread_values = c.spread.paths.map((p) => select(env.result, p)[0]);
          if (c.compare) run.shown = [...new Set(select(env.result, c.compare.show).map((v) => JSON.stringify(v)))].slice(0, c.compare.max).map((v) => JSON.parse(v) as unknown);
        }
      }
      run.pass = run.failures.length === 0;
      runs.push(run);
    }
  }
  const spread = Object.fromEntries(cases.flatMap((c) => (c.spread ? [[c.id, spreadOf(c.spread, runs.filter((r) => r.case_id === c.id))]] : [])));
  // Stable: every repeat of a case did the same Playbook steps, returned the same shape, and
  // kept its scores within the case's spread limit.
  const stable = Object.fromEntries(
    cases.map((c) => {
      const rs = runs.filter((r) => r.case_id === c.id);
      const sig = (r: CaseRun) => `${r.steps_done.join(",")}|${r.result_keys.join(",")}`;
      return [c.id, rs.every((r) => sig(r) === sig(rs[0]!)) && !spread[c.id]?.over.length];
    }),
  );
  return {
    agent: agentName,
    model: MODEL_IDS[agent.contract.model],
    started_at: started.toISOString(),
    hashes: contentHashes(deps.root, agent),
    cases: cases.length,
    runs,
    pass_rate: runs.filter((r) => r.pass).length / runs.length,
    stable,
    spread,
  };
}

// A path missing from any repeat that returned a result counts as over the limit.
export function spreadOf(rule: { paths: string[]; max: number }, runs: CaseRun[]): { widest: number; over: string[] } {
  const done = runs.filter((r) => r.spread_values);
  let widest = 0;
  const over: string[] = [];
  rule.paths.forEach((p, i) => {
    const vs = done.map((r) => r.spread_values![i]);
    if (vs.some((v) => typeof v !== "number")) return void over.push(`${p}: missing`);
    const range = Math.max(...(vs as number[])) - Math.min(...(vs as number[]));
    widest = Math.max(widest, range);
    if (range > rule.max) over.push(`${p}: ${(vs as number[]).join("/")}`);
  });
  return { widest, over };
}

// Expectations met out of expectations checked, across all runs.
export function scoreReport(report: Pick<EvalReport, "runs">): { passed: number; total: number } {
  const total = report.runs.reduce((n, r) => n + r.observed.length, 0);
  const failed = report.runs.reduce((n, r) => n + Math.min(r.failures.length, r.observed.length), 0);
  return { passed: total - failed, total };
}

// The newest saved report made with the agent, Playbook and Skills as they are now.
export function latestReport(root: string, agent: Agent): EvalReport | undefined {
  const dir = join(root, "evals", agent.contract.name, "results");
  if (!existsSync(dir)) return undefined;
  const now = JSON.stringify(contentHashes(root, agent));
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort().reverse()) {
    const r = JSON.parse(readFileSync(join(dir, f), "utf8")) as EvalReport;
    if (JSON.stringify(r.hashes) === now) return r;
  }
  return undefined;
}

export function saveReport(root: string, report: EvalReport): string {
  const dir = join(root, "evals", report.agent, "results");
  mkdirSync(dir, { recursive: true });
  const h = createHash("sha256").update(JSON.stringify(report.hashes)).digest("hex").slice(0, 8);
  const file = join(dir, `${report.started_at.slice(0, 16).replace(":", "")}-${report.model}-${h}.json`);
  writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
  return file;
}
