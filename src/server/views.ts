import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { parseActivity } from "../core/activity.ts";
import { loadFlow, type Step } from "../core/flow.ts";
import type { Registry } from "../core/registry.ts";
import { listRunIds, RunStore, StepStatus } from "../core/state.ts";
import { candidateGroups, findTool } from "../toolbox/admin.ts";
import { ref, type ToolVersion } from "../toolbox/model.ts";
import { allPrivateShelves, listVersions, readSource, sharedShelf } from "../toolbox/store.ts";
import type { FlowEntry, LogEvent, RunSummary, RunView, StepDetail, StepNode, ToolboxView, ToolDetail, ToolRow } from "./api-types.ts";

// Read-only views of runs and Toolboxes, built from disk on every call. Runs are driven by
// separate processes, so disk is the only shared truth.

export type Root = { name: string; dir: string; registry: () => Promise<Registry> };

export const STEP_PATH = /^[a-z][a-z0-9-]*(\/\d+\/[a-z][a-z0-9-]*)*$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const readJsonl = <T>(file: string): T[] =>
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .flatMap((l) => {
          try {
            return [JSON.parse(l) as T];
          } catch {
            return [];
          }
        })
    : [];

const readJsonIf = (file: string): unknown => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined);

export function listFlows(roots: Root[]): FlowEntry[] {
  return roots.flatMap((root) => {
    const dir = join(root.dir, "flows");
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .filter((f) => f.endsWith(".yaml"))
      .sort()
      .map((f) => {
        const flow = loadFlow(join(dir, f));
        return { id: `${root.name}/${flow.name}`, root: root.name, name: flow.name, description: flow.description, example_input: readJsonIf(join(dir, `${flow.name}.input.json`)) ?? {} };
      });
  });
}

export function flowPath(roots: Root[], id: string): { root: Root; path: string } {
  const [rootName, name] = id.split("/");
  const root = roots.find((r) => r.name === rootName);
  const path = root && name && /^[a-z][a-z0-9-]*$/.test(name) ? join(root.dir, "flows", `${name}.yaml`) : undefined;
  if (!root || !path || !existsSync(path)) throw new Error(`unknown flow '${id}'`);
  return { root, path };
}

const rootName = (roots: Root[], dir: string) => roots.find((r) => r.dir === dir)?.name ?? basename(dir);

function readStatus(store: RunStore, path: string): StepStatus | undefined {
  return existsSync(join(store.dir, "steps", path, "status.json")) ? store.status(path) : undefined;
}

function summarize(store: RunStore, roots: Root[]): RunSummary {
  const r = store.run();
  const pid = store.lockHolder();
  const gate = r.state === "waiting_for_gate" ? store.knownStepPaths().find((p) => store.status(p).state === "awaiting_approval") : undefined;
  return {
    run_id: r.run_id,
    flow: r.flow,
    root: rootName(roots, r.root),
    state: r.state,
    ...(r.error ? { error: r.error } : {}),
    ...(r.resume_after ? { resume_after: r.resume_after } : {}),
    created_at: r.created_at,
    updated_at: r.updated_at,
    ...(pid !== undefined ? { driver_pid: pid } : {}),
    ...(gate ? { open_gate: gate } : {}),
  };
}

export const listRuns = (workspace: string, roots: Root[]): RunSummary[] => listRunIds(workspace).map((id) => summarize(RunStore.open(workspace, id), roots));

const label = (s: Step) => (s.kind === "agent" ? s.agent : s.kind === "script" ? s.script : s.kind === "gate" ? s.prompt : `over ${s.over}`);

const rawFiles = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .map((f) => /^raw-attempt-(\d+)\.jsonl$/.exec(f))
        .filter((m) => m !== null)
        .map((m) => ({ attempt: Number(m[1]), file: join(dir, m[0]) }))
        .sort((a, b) => a.attempt - b.attempt)
    : [];

function nodes(steps: Step[], prefix: string, store: RunStore): StepNode[] {
  return steps.map((step) => {
    const path = `${prefix}${step.id}`;
    const status = readStatus(store, path);
    const dir = join(store.dir, "steps", path);
    const node: StepNode = { id: step.id, path, kind: step.kind, label: label(step), state: status?.state ?? "pending", attempts: status?.attempts ?? 0 };
    if (status?.error) node.error = status.error;
    if (status?.started_at) node.started_at = status.started_at;
    if (status) node.updated_at = status.updated_at;
    const latest = rawFiles(dir).at(-1);
    if (latest) node.activity_bytes = statSync(latest.file).size;
    if (step.kind === "foreach" && existsSync(dir)) {
      node.iterations = readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^\d+$/.test(d.name))
        .map((d) => Number(d.name))
        .sort((a, b) => a - b)
        .map((index) => ({ index, steps: nodes(step.steps, `${path}/${index}/`, store) }));
    }
    return node;
  });
}

export function runView(workspace: string, runId: string, roots: Root[]): RunView {
  const store = RunStore.open(workspace, runId);
  const run = store.run();
  return { run: { ...summarize(store, roots), input: run.input, pins: run.pins }, steps: nodes(loadFlow(run.flow_path).steps, "", store) };
}

function findStep(steps: Step[], path: string): Step {
  const parts = path.split("/");
  let level = steps;
  let found: Step | undefined;
  for (let i = 0; i < parts.length; i += 2) {
    found = level.find((s) => s.id === parts[i]);
    if (!found) break;
    if (i + 2 < parts.length) {
      if (found.kind !== "foreach") break;
      level = found.steps;
    }
  }
  if (!found || found.id !== parts.at(-1)) throw new Error(`no step '${path}' in this flow`);
  return found;
}

function openStep(workspace: string, runId: string, path: string) {
  if (!STEP_PATH.test(path)) throw new Error(`invalid step path '${path}'`);
  const store = RunStore.open(workspace, runId);
  const step = findStep(loadFlow(store.run().flow_path).steps, path);
  return { store, step, dir: join(store.dir, "steps", path) };
}

export function stepDetail(workspace: string, runId: string, path: string): StepDetail {
  const { store, step, dir } = openStep(workspace, runId, path);
  const status = readStatus(store, path);
  const files = existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => ({ name: d.name, bytes: statSync(join(dir, d.name)).size }))
    : [];
  const rejected = files
    .map((f) => /^rejected-attempt-(\d+)\.json$/.exec(f.name))
    .filter((m) => m !== null)
    .map((m) => ({ attempt: Number(m[1]), answer: readJsonIf(join(dir, m[0])) }));
  const output = readJsonIf(join(dir, "output.json"));
  const trace = readJsonIf(join(dir, "playbook-trace.json"));
  return {
    path,
    kind: step.kind,
    label: label(step),
    state: status?.state ?? "pending",
    attempts: status?.attempts ?? 0,
    ...(status?.error ? { error: status.error } : {}),
    files,
    ...(output !== undefined ? { output } : {}),
    log: readJsonl<LogEvent>(join(dir, "log.jsonl")),
    ...(step.kind === "gate" && existsSync(join(dir, "show.json"))
      ? { gate: { prompt: readFileSync(join(dir, "prompt.txt"), "utf8").trim(), show: readJsonIf(join(dir, "show.json")), ...(step.view ? { view: step.view } : {}) } }
      : {}),
    ...(trace !== undefined ? { playbook_trace: trace } : {}),
    toolbox_calls: readJsonl<Record<string, unknown>>(join(dir, "toolbox-calls.jsonl")),
    attempts_activity: rawFiles(dir).map(({ attempt, file }) => ({ attempt, events: parseActivity(readFileSync(file, "utf8")) })),
    rejected,
  };
}

export function stepFile(workspace: string, runId: string, path: string, name: string): string {
  const { dir } = openStep(workspace, runId, path);
  if (!FILE_NAME.test(name) || !existsSync(join(dir, name)) || !statSync(join(dir, name)).isFile()) throw new Error(`no file '${name}' in ${path}`);
  return readFileSync(join(dir, name), "utf8");
}

const usesOf = (v: ToolVersion) => readJsonl<{ at: string; agent: string; ok: boolean; ms: number; error?: string }>(join(v.dir, "uses.jsonl"));

function toolRow(root: Root, v: ToolVersion): ToolRow {
  const m = v.manifest;
  return {
    root: root.name,
    ref: ref(v),
    name: m.name,
    owner: v.shelf.kind === "shared" ? "shared" : v.shelf.agent,
    version: m.version,
    status: v.status,
    successes: v.successes,
    runs: usesOf(v).length,
    hash: v.hash,
    purpose: m.purpose,
    created_by: m.created_by,
    created_at: m.created_at,
    ...(m.based_on ? { based_on: m.based_on } : {}),
    ...(m.network_reason ? { network_reason: m.network_reason } : {}),
  };
}

export function toolboxView(roots: Root[]): ToolboxView {
  return {
    tools: roots.flatMap((root) =>
      [sharedShelf(root.dir), ...allPrivateShelves(root.dir)]
        .flatMap(listVersions)
        .map((v) => toolRow(root, v))
        .sort((a, b) => a.ref.localeCompare(b.ref, undefined, { numeric: true })),
    ),
    candidates: roots.flatMap((root) => candidateGroups(root.dir).map((c) => ({ root: root.name, ...c }))),
  };
}

export function toolDetail(root: Root, toolRef: string): ToolDetail {
  const v = findTool(root.dir, toolRef);
  const rejected = readJsonIf(join(v.dir, "rejected.json")) as { note?: string } | undefined;
  return {
    ...toolRow(root, v),
    manifest: v.manifest,
    ...readSource(v),
    ...(rejected?.note ? { rejected_note: rejected.note } : {}),
    uses: usesOf(v).slice(-50).reverse(),
  };
}
