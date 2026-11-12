import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const StepState = z.enum(["pending", "running", "done", "failed", "awaiting_approval"]);
export type StepState = z.infer<typeof StepState>;

export const StepStatus = z.strictObject({
  state: StepState,
  attempts: z.number().int().nonnegative(),
  error: z.string().optional(),
  started_at: z.string().optional(),
  updated_at: z.string(),
});
export type StepStatus = z.infer<typeof StepStatus>;

export const RunState = z.enum(["running", "waiting_for_gate", "paused", "failed", "done"]);
export type RunState = z.infer<typeof RunState>;

export const RunRecord = z.strictObject({
  run_id: z.string(),
  flow: z.string(),
  flow_path: z.string(),
  root: z.string(),
  input: z.unknown(),
  state: RunState,
  error: z.string().optional(),
  resume_after: z.string().optional(),
  pins: z.record(z.string(), z.string()),
  // Every gate rejection, kept across reruns so later steps can act on what the owner said.
  owner_notes: z.array(z.strictObject({ gate: z.string(), note: z.string(), at: z.string() })).default([]),
  created_at: z.string(),
  updated_at: z.string(),
});
export type RunRecord = z.infer<typeof RunRecord>;

const now = () => new Date().toISOString();

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

// Write via rename so a kill mid-write never leaves a half-written JSON file.
function writeJsonAtomic(path: string, value: unknown): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(tmp, path);
}

function readJson<T>(path: string, schema: z.ZodType<T>): T {
  return schema.parse(JSON.parse(readFileSync(path, "utf8")));
}

export class RunStore {
  readonly dir: string;

  constructor(workspace: string, readonly runId: string) {
    this.dir = join(workspace, "runs", runId);
  }

  static create(workspace: string, record: Omit<RunRecord, "created_at" | "updated_at" | "state" | "owner_notes">): RunStore {
    const store = new RunStore(workspace, record.run_id);
    if (existsSync(store.dir)) throw new Error(`run ${record.run_id} already exists`);
    mkdirSync(join(store.dir, "steps"), { recursive: true });
    writeJsonAtomic(join(store.dir, "run.json"), { ...record, state: "running", created_at: now(), updated_at: now() });
    return store;
  }

  static open(workspace: string, runId: string): RunStore {
    const store = new RunStore(workspace, runId);
    if (!existsSync(join(store.dir, "run.json"))) throw new Error(`run ${runId} not found in ${workspace}`);
    return store;
  }

  // One process drives a run at a time. A lock left by a dead process (e.g. after kill -9)
  // is taken over; a lock held by a live process is refused.
  acquireLock(): () => void {
    const holder = this.lockHolder();
    if (holder !== undefined && holder !== process.pid) throw new Error(`run ${this.runId} is being driven by process ${holder}`);
    this.claimLock(process.pid);
    return () => rmSync(join(this.dir, "run.lock"), { force: true });
  }

  // The live process driving this run, if any.
  lockHolder(): number | undefined {
    const file = join(this.dir, "run.lock");
    if (!existsSync(file)) return undefined;
    const pid = Number(readFileSync(file, "utf8").trim());
    return Number.isInteger(pid) && pid > 0 && isAlive(pid) ? pid : undefined;
  }

  // Lets a parent hand the lock to a driver process it just spawned, so nothing else can
  // start driving the run while that child boots.
  claimLock(pid: number): void {
    writeFileSync(join(this.dir, "run.lock"), `${pid}\n`);
  }

  run(): RunRecord {
    return readJson(join(this.dir, "run.json"), RunRecord);
  }

  updateRun(patch: Partial<Pick<RunRecord, "state" | "error" | "resume_after" | "pins" | "owner_notes">>): void {
    const next: Record<string, unknown> = { ...this.run(), ...patch, updated_at: now() };
    for (const key of ["error", "resume_after"] as const) if (patch[key] === undefined && key in patch) delete next[key];
    writeJsonAtomic(join(this.dir, "run.json"), next);
  }

  stepDir(path: string): string {
    const dir = join(this.dir, "steps", path);
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  status(path: string): StepStatus {
    const file = join(this.dir, "steps", path, "status.json");
    if (!existsSync(file)) return { state: "pending", attempts: 0, updated_at: now() };
    return readJson(file, StepStatus);
  }

  // started_at marks when the step began its current run (or when a gate opened); it is kept
  // until the step finishes, so the UI can show how long a step took.
  setStatus(path: string, status: Omit<StepStatus, "updated_at" | "started_at">): void {
    const prev = existsSync(join(this.dir, "steps", path, "status.json")) ? this.status(path) : undefined;
    const active = (s?: StepState) => s === "running" || s === "awaiting_approval";
    const started_at = active(status.state) && !active(prev?.state) ? now() : (prev?.started_at ?? (active(status.state) ? now() : undefined));
    writeJsonAtomic(join(this.stepDir(path), "status.json"), { ...status, ...(started_at ? { started_at } : {}), updated_at: now() });
  }

  output(path: string): unknown {
    return JSON.parse(readFileSync(join(this.dir, "steps", path, "output.json"), "utf8"));
  }

  writeOutput(path: string, value: unknown): void {
    writeJsonAtomic(join(this.stepDir(path), "output.json"), value);
  }

  log(path: string, event: Record<string, unknown>): void {
    appendFileSync(join(this.stepDir(path), "log.jsonl"), `${JSON.stringify({ at: now(), ...event })}\n`);
  }

  // Removes everything a step produced so it can run again from scratch. Logs are kept.
  resetStep(path: string): void {
    const dir = join(this.dir, "steps", path);
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      if (entry !== "log.jsonl") rmSync(join(dir, entry), { recursive: true, force: true });
    }
  }

  // All step paths that have state on disk, e.g. "outline", "sections/0/write".
  knownStepPaths(): string[] {
    const out: string[] = [];
    const walk = (rel: string) => {
      const abs = join(this.dir, "steps", rel);
      if (existsSync(join(abs, "status.json"))) out.push(rel);
      for (const e of readdirSync(abs, { withFileTypes: true })) if (e.isDirectory()) walk(rel ? `${rel}/${e.name}` : e.name);
    };
    walk("");
    return out;
  }
}

export function listRunIds(workspace: string): string[] {
  const dir = join(workspace, "runs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "run.json")))
    .map((d) => d.name)
    .sort()
    .reverse();
}
