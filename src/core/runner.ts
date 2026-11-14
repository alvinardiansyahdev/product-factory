import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { loadAgent, loadSkills, type Agent, type Skill } from "./agents.ts";
import { buildTask, type AgentInvoker } from "./agent-call.ts";
import { toClaudeJsonSchema } from "./claude-call.ts";
import { loadFlow, resolveRef, type Flow, type Step } from "./flow.ts";
import type { Registry } from "./registry.ts";
import { RunStore, type RunState } from "./state.ts";
import { missingMandatorySteps, parseEnvelope, wireEnvelope } from "../schemas/envelope.ts";

export const MAX_ATTEMPTS = 2; // one retry with validator errors, then a visible failure
export const USAGE_LIMIT_BACKOFF_MS = 30 * 60 * 1000;

export type RunnerDeps = {
  root: string; // holds agents/, skills/, registry
  workspace: string;
  registry: Registry;
  invokeAgent: AgentInvoker;
};

type Scope = { input: unknown; outputs: Map<string, unknown>; item?: unknown; owner_notes: unknown[] };
type Outcome = "continue" | "stop";

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16);

function agentNames(steps: Step[]): string[] {
  return steps.flatMap((s) => (s.kind === "agent" ? [s.agent] : s.kind === "foreach" ? agentNames(s.steps) : []));
}

// Content hashes of everything that shapes agent behaviour, pinned at run start (version pinning).
export function computePins(root: string, flowPath: string, flow: Flow): Record<string, string> {
  const pins: Record<string, string> = { [relative(root, flowPath)]: sha256(flowPath) };
  for (const name of new Set(agentNames(flow.steps))) {
    const agent = loadAgent(root, name);
    for (const file of ["agent.md", "playbook.md"]) pins[`agents/${name}/${file}`] = sha256(join(agent.dir, file));
    for (const skill of agent.contract.skills) pins[`skills/${skill}/SKILL.md`] = sha256(join(root, "skills", skill, "SKILL.md"));
  }
  return pins;
}

function newRunId(flow: string): string {
  return `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-${flow}-${randomBytes(2).toString("hex")}`;
}

export function startRun(flowPath: string, input: unknown, deps: RunnerDeps): string {
  const absFlow = resolve(flowPath);
  const flow = loadFlow(absFlow);
  validateFlow(flow, deps);
  const runId = newRunId(flow.name);
  RunStore.create(deps.workspace, {
    run_id: runId,
    flow: flow.name,
    flow_path: absFlow,
    root: deps.root,
    input,
    pins: computePins(deps.root, absFlow, flow),
  });
  return runId;
}

// Static checks before anything runs: agents exist and are runnable, inputs match contracts,
// scripts and checks are registered.
export function validateFlow(flow: Flow, deps: Pick<RunnerDeps, "root" | "registry">): void {
  const problems: string[] = [];
  const skills = loadSkills(deps.root);
  const walk = (steps: Step[]) => {
    for (const s of steps) {
      if (s.kind === "agent") {
        let agent: Agent;
        try {
          agent = loadAgent(deps.root, s.agent);
        } catch (e) {
          problems.push(`${s.id}: ${(e as Error).message}`);
          continue;
        }
        const c = agent.contract;
        if (!deps.registry.schemas[c.output_schema]) problems.push(`${s.id}: output schema ${c.output_schema} is not defined yet`);
        if (agent.playbook.front.status === "stub") problems.push(`${s.id}: ${c.name} playbook is a stub`);
        for (const sk of c.skills) {
          const skill = skills.get(sk);
          if (!skill) problems.push(`${s.id}: skill ${sk} missing`);
          else if (skill.front.status === "stub") problems.push(`${s.id}: skill ${sk} is a stub`);
        }
        const given = Object.keys(s.inputs);
        const allowed = new Set([...c.inputs, ...(c.optional_inputs ?? [])]);
        if (c.inputs.some((i) => !given.includes(i)) || given.some((i) => !allowed.has(i)))
          problems.push(`${s.id}: inputs {${[...given].sort().join(",")}} do not match ${c.name} contract {${[...c.inputs].sort().join(",")}}${c.optional_inputs?.length ? ` + optional {${c.optional_inputs.join(",")}}` : ""}`);
        for (const ch of s.checks) if (!deps.registry.checks[ch]) problems.push(`${s.id}: unknown check ${ch}`);
      } else if (s.kind === "script") {
        if (!deps.registry.scripts[s.script]) problems.push(`${s.id}: unknown script ${s.script}`);
        for (const ch of s.checks) if (!deps.registry.checks[ch]) problems.push(`${s.id}: unknown check ${ch}`);
      } else if (s.kind === "foreach") {
        walk(s.steps);
      }
    }
  };
  walk(flow.steps);
  if (problems.length > 0) throw new Error(`flow ${flow.name} is not runnable:\n- ${problems.join("\n- ")}`);
}

export async function resumeRun(runId: string, deps: RunnerDeps, opts: { allowDrift?: boolean } = {}): Promise<RunState> {
  const store = RunStore.open(deps.workspace, runId);
  const run = store.run();
  const flow = loadFlow(run.flow_path);
  const pins = computePins(deps.root, run.flow_path, flow);
  const drift = Object.keys({ ...pins, ...run.pins }).filter((k) => pins[k] !== run.pins[k]);
  if (drift.length > 0 && !opts.allowDrift) {
    throw new Error(`run ${runId} was pinned to other versions of: ${drift.join(", ")}. Start a new run or pass allowDrift.`);
  }
  const release = store.acquireLock();
  try {
    // An accepted drift becomes the new pin, so later resumes (e.g. after a gate) need no flag.
    store.updateRun({ state: "running", error: undefined, resume_after: undefined, ...(drift.length ? { pins } : {}) });
    const skills = loadSkills(deps.root);
    const scope: Scope = { input: run.input, outputs: new Map(), owner_notes: run.owner_notes };
    try {
      const outcome = await execSteps(flow.steps, "", scope, { store, deps, skills });
      if (outcome === "continue") store.updateRun({ state: "done" });
    } catch (e) {
      store.updateRun({ state: "failed", error: (e as Error).message });
    }
    return store.run().state;
  } finally {
    release();
  }
}

type Ctx = { store: RunStore; deps: RunnerDeps; skills: Map<string, Skill> };

async function execSteps(steps: Step[], prefix: string, scope: Scope, ctx: Ctx): Promise<Outcome> {
  for (const step of steps) {
    const path = `${prefix}${step.id}`;
    const status = ctx.store.status(path);
    if (status.state === "done") {
      scope.outputs.set(step.id, ctx.store.output(path));
      continue;
    }
    if (status.state === "awaiting_approval") {
      ctx.store.updateRun({ state: "waiting_for_gate" });
      return "stop";
    }
    // pending, or running/failed left over from a crash or an earlier failure: start clean.
    if (step.kind !== "foreach") ctx.store.resetStep(path);
    const outcome = await execStep(step, path, scope, ctx);
    if (outcome === "stop") return "stop";
  }
  return "continue";
}

function writeInputs(dir: string, inputs: Record<string, string>, scope: Scope): Record<string, unknown> {
  const values = Object.fromEntries(Object.entries(inputs).map(([file, ref]) => [file, resolveRef(ref, scope)]));
  materializeInputs(dir, values);
  return values;
}

// Writes step inputs into a step dir: JSON for `.json`, text for other names, a folder for `name/`.
export function materializeInputs(dir: string, values: Record<string, unknown>): void {
  for (const [file, value] of Object.entries(values)) {
    if (file.endsWith("/")) writeDirInput(join(dir, file), value, file);
    else writeFileSync(join(dir, file), typeof value === "string" && !file.endsWith(".json") ? value : `${JSON.stringify(value, null, 2)}\n`);
  }
}

// An input named `name/` is a folder: its value maps plain file names to text contents, or to
// `{ copy: "/abs/path" }` for a binary file such as an owner's screenshot.
function writeDirInput(path: string, value: unknown, name: string) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`input ${name} must be an object of file name to text`);
  mkdirSync(path, { recursive: true });
  for (const [f, content] of Object.entries(value)) {
    const copy = typeof content === "object" && content !== null && typeof (content as { copy?: unknown }).copy === "string" ? (content as { copy: string }).copy : null;
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(f) || (typeof content !== "string" && !copy)) throw new Error(`input ${name}: '${f}' must be a plain file name with text content or { copy: path }`);
    if (copy) copyFileSync(copy, join(path, f));
    else writeFileSync(join(path, f), content as string);
  }
}

async function execStep(step: Step, path: string, scope: Scope, ctx: Ctx): Promise<Outcome> {
  const { store } = ctx;
  switch (step.kind) {
    case "gate": {
      const dir = store.stepDir(path);
      writeFileSync(join(dir, "show.json"), `${JSON.stringify(resolveRef(step.show, scope), null, 2)}\n`);
      writeFileSync(join(dir, "prompt.txt"), `${step.prompt}\n`);
      store.setStatus(path, { state: "awaiting_approval", attempts: 0 });
      store.log(path, { event: "gate_opened" });
      store.updateRun({ state: "waiting_for_gate" });
      return "stop";
    }
    case "script": {
      const dir = store.stepDir(path);
      store.setStatus(path, { state: "running", attempts: 1 });
      const values = writeInputs(dir, step.inputs, scope);
      const fn = ctx.deps.registry.scripts[step.script];
      if (!fn) throw new Error(`${path}: unknown script ${step.script}`);
      const output = await fn(values);
      const errors = step.checks.flatMap((name) => ctx.deps.registry.checks[name]?.(output) ?? [`unknown check ${name}`]);
      if (errors.length > 0) return fail(path, `checks failed: ${errors.join("; ")}`, 1, ctx);
      store.writeOutput(path, output);
      store.setStatus(path, { state: "done", attempts: 1 });
      store.log(path, { event: "done" });
      scope.outputs.set(step.id, output);
      return "continue";
    }
    case "agent":
      return execAgentStep(step, path, scope, ctx);
    case "foreach": {
      const items = resolveRef(step.over, scope);
      if (!Array.isArray(items)) throw new Error(`${path}: '${step.over}' is not an array`);
      store.setStatus(path, { state: "running", attempts: 1 });
      const results: Record<string, unknown>[] = [];
      for (const [i, item] of items.entries()) {
        const child: Scope = { input: scope.input, outputs: new Map(scope.outputs), item, owner_notes: scope.owner_notes };
        const outcome = await execSteps(step.steps, `${path}/${i}/`, child, ctx);
        if (outcome === "stop") return "stop";
        results.push(Object.fromEntries(step.steps.map((s) => [s.id, child.outputs.get(s.id)])));
      }
      store.writeOutput(path, results);
      store.setStatus(path, { state: "done", attempts: 1 });
      scope.outputs.set(step.id, results);
      return "continue";
    }
  }
}

async function execAgentStep(step: Extract<Step, { kind: "agent" }>, path: string, scope: Scope, ctx: Ctx): Promise<Outcome> {
  const { store, deps } = ctx;
  const agent = loadAgent(deps.root, step.agent);
  const schema = deps.registry.schemas[agent.contract.output_schema];
  if (!schema) throw new Error(`${path}: output schema ${agent.contract.output_schema} is not defined`);
  const wireSchema = toClaudeJsonSchema(wireEnvelope(schema));
  const skills = agent.contract.skills.map((s) => {
    const skill = ctx.skills.get(s);
    if (!skill) throw new Error(`${path}: skill ${s} missing`);
    return skill;
  });
  const dir = store.stepDir(path);
  writeInputs(dir, step.inputs, scope);
  let errors: string[] = [];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    store.setStatus(path, { state: "running", attempts: attempt });
    store.log(path, { event: "attempt", attempt });
    const response = await deps.invokeAgent({
      agent,
      skills,
      task: buildTask(step.task, Object.keys(step.inputs), errors),
      stepDir: dir,
      attempt,
      jsonSchema: wireSchema,
    });
    if (response.kind === "usage_limited") {
      const resumeAfter = response.resumeAfter ?? new Date(Date.now() + USAGE_LIMIT_BACKOFF_MS).toISOString();
      store.setStatus(path, { state: "pending", attempts: attempt - 1 });
      store.log(path, { event: "usage_limited", message: response.message, resume_after: resumeAfter });
      store.updateRun({ state: "paused", resume_after: resumeAfter });
      return "stop";
    }
    if (response.kind === "error") {
      errors = [response.message];
      store.log(path, { event: "error", attempt, message: response.message });
      continue;
    }
    const parsed = parseEnvelope(schema, response.output);
    if (!parsed.success) {
      errors = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
      writeFileSync(join(dir, `rejected-attempt-${attempt}.json`), `${JSON.stringify(response.output, null, 2)}\n`);
      store.log(path, { event: "rejected", attempt, errors });
      continue;
    }
    const env = parsed.data;
    if (env.status === "blocked") {
      return fail(path, `agent blocked: ${env.blocked_reason} (missing: ${env.missing_inputs.join(", ") || "none"})`, attempt, ctx);
    }
    errors = [
      ...missingMandatorySteps(env.playbook_trace, agent.playbook.front.mandatory_steps).map((s) => `mandatory playbook step '${s}' not done`),
      ...step.checks.flatMap((name) => deps.registry.checks[name]?.(env.result) ?? [`unknown check ${name}`]),
    ];
    if (errors.length > 0) {
      writeFileSync(join(dir, `rejected-attempt-${attempt}.json`), `${JSON.stringify(env, null, 2)}\n`);
      store.log(path, { event: "rejected", attempt, errors });
      continue;
    }
    writeFileSync(join(dir, "playbook-trace.json"), `${JSON.stringify(env.playbook_trace, null, 2)}\n`);
    store.writeOutput(path, env.result);
    store.setStatus(path, { state: "done", attempts: attempt });
    store.log(path, { event: "done", attempt });
    scope.outputs.set(step.id, env.result);
    return "continue";
  }
  return fail(path, errors.join("; "), MAX_ATTEMPTS, ctx);
}

function fail(path: string, error: string, attempts: number, ctx: Ctx): Outcome {
  ctx.store.setStatus(path, { state: "failed", attempts, error });
  ctx.store.log(path, { event: "failed", error });
  ctx.store.updateRun({ state: "failed", error: `${path}: ${error}` });
  return "stop";
}

// Gate decisions. Approve stores the (optionally edited) content as the step output.
export function decideGate(
  deps: Pick<RunnerDeps, "workspace">,
  runId: string,
  path: string,
  decision: { approve: true; edited?: unknown; note?: string } | { approve: false; note: string },
): void {
  const store = RunStore.open(deps.workspace, runId);
  if (store.status(path).state !== "awaiting_approval") throw new Error(`${path} is not waiting for approval`);
  const dir = store.stepDir(path);
  if (decision.approve) {
    const shown: unknown = JSON.parse(readFileSync(join(dir, "show.json"), "utf8"));
    const approved = decision.edited ?? shown;
    store.writeOutput(path, { approved, edited: decision.edited !== undefined, note: decision.note ?? null });
    store.setStatus(path, { state: "done", attempts: 0 });
    store.log(path, { event: "approved", edited: decision.edited !== undefined, note: decision.note ?? null });
    store.updateRun({ state: "running" });
  } else {
    store.setStatus(path, { state: "failed", attempts: 0, error: `rejected: ${decision.note}` });
    store.log(path, { event: "rejected", note: decision.note });
    const notes = [...store.run().owner_notes, { gate: path, note: decision.note, at: new Date().toISOString() }];
    store.updateRun({ state: "failed", error: `${path} rejected: ${decision.note}`, owner_notes: notes });
  }
}

// Rerun from a step: that step and everything after it in flow order is reset. Inside a
// foreach iteration only that iteration's later siblings are reset, so other iterations
// (e.g. other Sections) stay untouched; the foreach itself and later top-level steps rerun.
export function rerunFrom(deps: Pick<RunnerDeps, "workspace">, runId: string, path: string): string[] {
  const store = RunStore.open(deps.workspace, runId);
  const flow = loadFlow(store.run().flow_path);
  const reset: string[] = [];
  const resetAll = (p: string) => {
    store.resetStep(p);
    reset.push(p);
  };
  const resetOwnFiles = (p: string) => {
    const dir = join(store.dir, "steps", p);
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isFile() && e.name !== "log.jsonl") rmSync(join(dir, e.name));
    reset.push(`${p} (own state)`);
  };
  const parts = path.split("/");
  const topIndex = flow.steps.findIndex((s) => s.id === parts[0]);
  if (topIndex < 0) throw new Error(`no top-level step '${parts[0]}'`);
  if (parts.length === 1) {
    for (const s of flow.steps.slice(topIndex)) resetAll(s.id);
  } else {
    const parent = flow.steps[topIndex];
    if (parent?.kind !== "foreach" || parts.length !== 3) throw new Error(`'${path}' is not <foreach>/<index>/<child>`);
    const childIndex = parent.steps.findIndex((s) => s.id === parts[2]);
    if (childIndex < 0) throw new Error(`no step '${parts[2]}' in foreach '${parent.id}'`);
    for (const s of parent.steps.slice(childIndex)) resetAll(`${parts[0]}/${parts[1]}/${s.id}`);
    resetOwnFiles(parent.id);
    for (const s of flow.steps.slice(topIndex + 1)) resetAll(s.id);
  }
  store.updateRun({ state: "running", error: undefined });
  return reset;
}
