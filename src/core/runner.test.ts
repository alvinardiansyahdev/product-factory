import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, appendFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentInvoker, AgentRequest, AgentResponse } from "./agent-call.ts";
import { resolveRef } from "./flow.ts";
import { decideGate, rerunFrom, resumeRun, startRun, validateFlow, type RunnerDeps } from "./runner.ts";
import { RunStore } from "./state.ts";
import { loadFlow } from "./flow.ts";
import { registry as toyRegistry } from "../../spikes/toy/registry.ts";

const fixture = fileURLToPath(new URL("../../spikes/toy", import.meta.url));
const TEXT = "Freelancers lose money when clients change scope. Written scope documents reduce disputes. Deposits protect cash flow.";
const TRACE = ["check-inputs", "extract-points", "write-title"].map((step) => ({ step, status: "done", evidence_ids: [] }));
const good = { status: "ok", playbook_trace: TRACE, result: { title: "Protect freelance scope", points: ["Scope changes cost money", "Deposits protect cash flow"] } };

let root: string;
let workspace: string;
let calls: AgentRequest[];
let script: AgentResponse[];

const fakeInvoker: AgentInvoker = async (req) => {
  calls.push(req);
  const next = script.shift();
  if (!next) throw new Error("fake invoker: no scripted response left");
  return next;
};

function deps(overrides: Partial<RunnerDeps> = {}): RunnerDeps {
  return { root, workspace, registry: toyRegistry, invokeAgent: fakeInvoker, ...overrides };
}
const flowPath = () => join(root, "flows", "toy.yaml");
const store = (runId: string) => RunStore.open(workspace, runId);

beforeEach(() => {
  const tmp = mkdtempSync(join(tmpdir(), "pf-runner-"));
  root = join(tmp, "root");
  workspace = join(tmp, "workspace");
  cpSync(fixture, root, { recursive: true });
  calls = [];
  script = [];
});
afterEach(() => rmSync(join(root, ".."), { recursive: true, force: true }));

describe("runner", () => {
  it("runs to the gate, then finishes after approval", async () => {
    script = [{ kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    expect(await resumeRun(runId, deps())).toBe("waiting_for_gate");
    expect(store(runId).status("approve").state).toBe("awaiting_approval");

    decideGate(deps(), runId, "approve", { approve: true });
    expect(await resumeRun(runId, deps())).toBe("done");
    expect(store(runId).output("assemble")).toEqual({
      title: "Protect freelance scope",
      points: [
        { point: "Scope changes cost money", words: 4 },
        { point: "Deposits protect cash flow", words: 4 },
      ],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.task).toContain("Input files in your working directory: text.json, stats.json");
  });

  it("keeps each gate rejection note on the run, across reruns", async () => {
    script = [{ kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    expect(store(runId).run().owner_notes).toEqual([]);
    await resumeRun(runId, deps());
    decideGate(deps(), runId, "approve", { approve: false, note: "Points are too vague." });
    rerunFrom(deps(), runId, "approve");
    expect(await resumeRun(runId, deps())).toBe("waiting_for_gate");
    decideGate(deps(), runId, "approve", { approve: false, note: "Still vague." });
    expect(store(runId).run().owner_notes.map((n) => [n.gate, n.note])).toEqual([
      ["approve", "Points are too vague."],
      ["approve", "Still vague."],
    ]);
    expect(resolveRef("run.owner_notes", { input: {}, outputs: new Map(), owner_notes: store(runId).run().owner_notes })).toHaveLength(2);
  });

  it("uses the edited gate content downstream", async () => {
    script = [{ kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    await resumeRun(runId, deps());
    decideGate(deps(), runId, "approve", { approve: true, edited: { title: "Edited", points: ["One point only"] } });
    await resumeRun(runId, deps());
    expect(store(runId).output("assemble")).toEqual({ title: "Edited", points: [{ point: "One point only", words: 3 }] });
  });

  it("retries once with the validator errors, then succeeds", async () => {
    script = [{ kind: "ok", output: { status: "ok", playbook_trace: TRACE, result: { title: "x" } } }, { kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    expect(await resumeRun(runId, deps())).toBe("waiting_for_gate");
    expect(calls[1]?.task).toContain("Your previous answer was rejected");
    expect(store(runId).status("summarize").attempts).toBe(2);
    expect(existsSync(join(store(runId).dir, "steps", "summarize", "rejected-attempt-1.json"))).toBe(true);
  });

  it("fails visibly when a mandatory playbook step is missing twice", async () => {
    const skipped = { ...good, playbook_trace: TRACE.slice(0, 2) };
    script = [{ kind: "ok", output: skipped }, { kind: "ok", output: skipped }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    expect(await resumeRun(runId, deps())).toBe("failed");
    expect(store(runId).status("summarize").error).toContain("mandatory playbook step 'write-title' not done");
  });

  it("fails a step through a named check", async () => {
    const long = { ...good, result: { title: "t", points: ["one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen"] } };
    script = [{ kind: "ok", output: long }, { kind: "ok", output: long }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    expect(await resumeRun(runId, deps())).toBe("failed");
    expect(store(runId).status("summarize").error).toContain("point over 15 words");
  });

  it("fails without retry when the agent is blocked", async () => {
    script = [{ kind: "ok", output: { status: "blocked", blocked_reason: "text is empty", missing_inputs: ["text.json"] } }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    expect(await resumeRun(runId, deps())).toBe("failed");
    expect(calls).toHaveLength(1);
    expect(store(runId).run().error).toContain("agent blocked: text is empty");
  });

  it("pauses on a usage limit and continues on resume", async () => {
    script = [{ kind: "usage_limited", message: "Claude usage limit reached" }, { kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    expect(await resumeRun(runId, deps())).toBe("paused");
    expect(store(runId).run().resume_after).toBeDefined();
    expect(await resumeRun(runId, deps())).toBe("waiting_for_gate");
  });

  it("resumes after a crash without redoing finished steps", async () => {
    let countRuns = 0;
    const counting = { ...toyRegistry, scripts: { ...toyRegistry.scripts, countWords: (i: Record<string, unknown>) => (countRuns++, toyRegistry.scripts.countWords!(i)) } };
    const crashing: AgentInvoker = async () => {
      throw new Error("process killed");
    };
    const runId = startRun(flowPath(), { text: TEXT }, deps({ registry: counting }));
    expect(await resumeRun(runId, deps({ registry: counting, invokeAgent: crashing }))).toBe("failed");
    expect(countRuns).toBe(1);

    script = [{ kind: "ok", output: good }];
    expect(await resumeRun(runId, deps({ registry: counting }))).toBe("waiting_for_gate");
    expect(countRuns).toBe(1);
  });

  it("reruns one foreach iteration without touching the others", async () => {
    script = [{ kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    await resumeRun(runId, deps());
    decideGate(deps(), runId, "approve", { approve: true });
    await resumeRun(runId, deps());
    const s = store(runId);
    const iteration0Log = readFileSync(join(s.dir, "steps", "per-point", "0", "measure", "log.jsonl"), "utf8");

    const reset = rerunFrom(deps(), runId, "per-point/1/measure");
    expect(reset).toEqual(["per-point/1/measure", "per-point (own state)", "assemble"]);
    expect(s.status("per-point/0/measure").state).toBe("done");
    expect(s.status("per-point/1/measure").state).toBe("pending");

    expect(await resumeRun(runId, deps())).toBe("done");
    expect(readFileSync(join(s.dir, "steps", "per-point", "0", "measure", "log.jsonl"), "utf8")).toBe(iteration0Log);
    expect(calls).toHaveLength(1);
  });

  it("refuses a second driver while a live process holds the run, but takes over a dead one's lock", async () => {
    script = [{ kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    const lock = join(store(runId).dir, "run.lock");
    writeFileSync(lock, `${process.ppid}\n`); // a live process that is not us
    await expect(resumeRun(runId, deps())).rejects.toThrow(/being driven by process/);
    writeFileSync(lock, "2147483646\n"); // no such process
    expect(await resumeRun(runId, deps())).toBe("waiting_for_gate");
    expect(existsSync(lock)).toBe(false);
  });

  it("refuses to resume when a pinned file changed", async () => {
    script = [{ kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    appendFileSync(join(root, "skills", "toy-plain-summary", "SKILL.md"), "\nA new rule. [HOUSE]\n");
    await expect(resumeRun(runId, deps())).rejects.toThrow(/skills\/toy-plain-summary\/SKILL.md/);
  });

  it("pins the new versions once a drift is allowed, so the next resume needs no flag", async () => {
    script = [{ kind: "ok", output: good }];
    const runId = startRun(flowPath(), { text: TEXT }, deps());
    appendFileSync(join(root, "skills", "toy-plain-summary", "SKILL.md"), "\nA new rule. [HOUSE]\n");
    expect(await resumeRun(runId, deps(), { allowDrift: true })).toBe("waiting_for_gate");
    decideGate(deps(), runId, "approve", { approve: true });
    expect(await resumeRun(runId, deps())).toBe("done");
  });
});

describe("validateFlow", () => {
  it("writes a folder input as one file per entry and refuses unsafe names", async () => {
    const yaml = (to: string) => `name: dirs\ndescription: Folder inputs.\nsteps:\n  - id: make\n    kind: script\n    script: make\n  - id: use\n    kind: script\n    script: use\n    inputs:\n      ${to}: steps.make.output\n`;
    const reg = (files: Record<string, string>) => ({ ...toyRegistry, scripts: { make: () => files, use: (i: Record<string, unknown>) => ({ got: Object.keys(i) }) } });
    writeFileSync(join(root, "flows", "dirs.yaml"), yaml("texts/"));
    const ok = startRun(join(root, "flows", "dirs.yaml"), {}, deps({ registry: reg({ "S001.md": "# One", "S002.md": "# Two" }) }));
    expect(await resumeRun(ok, deps({ registry: reg({ "S001.md": "# One", "S002.md": "# Two" }) }))).toBe("done");
    expect(readFileSync(join(store(ok).stepDir("use"), "texts", "S002.md"), "utf8")).toBe("# Two");

    const bad = startRun(join(root, "flows", "dirs.yaml"), {}, deps({ registry: reg({ "../escape.md": "x" }) }));
    expect(await resumeRun(bad, deps({ registry: reg({ "../escape.md": "x" }) }))).toBe("failed");
    expect(store(bad).run().error).toMatch(/plain file name/);
  });

  it("rejects step inputs that do not match the agent contract", () => {
    const path = flowPath();
    writeFileSync(path, readFileSync(path, "utf8").replace("stats.json: steps.count.output", "extra.json: steps.count.output"));
    expect(() => validateFlow(loadFlow(path), deps())).toThrow(/do not match toy-summarizer contract/);
  });

  it("rejects agents with a stub playbook", () => {
    const pb = join(root, "agents", "toy-summarizer", "playbook.md");
    writeFileSync(pb, readFileSync(pb, "utf8").replace("status: draft", "status: stub"));
    expect(() => validateFlow(loadFlow(flowPath()), deps())).toThrow(/playbook is a stub/);
  });

  it("rejects agents whose output schema is not defined", () => {
    expect(() => validateFlow(loadFlow(flowPath()), deps({ registry: { ...toyRegistry, schemas: { ToySummary: null } } }))).toThrow(
      /output schema ToySummary is not defined yet/,
    );
  });
});
