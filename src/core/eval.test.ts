import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentInvoker, AgentRequest, AgentResponse } from "./agent-call.ts";
import { checkExpectation, runEval, spreadOf, saveReport, select, type EvalDeps } from "./eval.ts";
import { registry as toyRegistry } from "../../spikes/toy/registry.ts";

const result = {
  title: "Protect scope",
  decisions: [
    { source_id: "S001", tier: "T1", tags: ["a"] },
    { source_id: "S002", tier: "T4", tags: [] },
  ],
};

describe("eval expectations", () => {
  it("selects by key, index, every element, and key=value", () => {
    expect(select(result, "decisions[source_id=S002].tier")).toEqual(["T4"]);
    expect(select(result, "decisions[*].tier")).toEqual(["T1", "T4"]);
    expect(select(result, "decisions[0].tags")).toEqual([["a"]]);
    expect(select(result, "decisions[source_id=S999].tier")).toEqual([undefined]);
  });

  it("checks every selected value and names what it got", () => {
    const e = (path: string, op: string, value: unknown) => ({ path, op, value, why: "test" }) as Parameters<typeof checkExpectation>[2];
    expect(checkExpectation(result, {}, e("decisions[source_id=S001].tier", "equals", "T1"), {})).toEqual([]);
    expect(checkExpectation(result, {}, e("decisions[*].tier", "in", ["T1", "T2"]), {})).toEqual(['decisions[*].tier in ["T1","T2"]: got "T4"']);
    expect(checkExpectation(result, {}, e("decisions", "min_items", 3), {})).toEqual(["decisions min_items 3: got \"2 items\""]);
    expect(checkExpectation(result, {}, e("title", "matches", "^protect"), {})).toEqual([]);
    expect(checkExpectation(result, {}, e("decisions[*].tier", "some", "T4"), {})).toEqual([]);
    expect(checkExpectation(result, {}, e("decisions[*].tier", "some", "T2"), {})).toEqual(['decisions[*].tier some "T2": got ["T1","T4"]']);
    expect(checkExpectation(result, { "a.json": 1 }, e("custom", "check", 2), { custom: (_r, inputs, v) => (inputs["a.json"] === v ? [] : ["differs"]) })).toEqual(["custom: differs"]);
  });
});

describe("runEval", () => {
  let root: string;
  let workspace: string;
  let calls: AgentRequest[];
  let replies: AgentResponse[];
  const invoke: AgentInvoker = async (req) => {
    calls.push(req);
    return replies.shift()!;
  };
  const trace = ["check-inputs", "extract-points", "write-title"].map((step) => ({ step, status: "done", evidence_ids: [] }));
  const reply = (points: string[], steps = trace): AgentResponse => ({ kind: "ok", output: { status: "ok", playbook_trace: steps, result: { title: "Scope", points } } });
  const deps = (): EvalDeps => ({
    root,
    workspace,
    invokeAgent: invoke,
    schemas: toyRegistry.schemas,
    resolveInput: (v) => (v && typeof v === "object" && "$upper" in v ? String((v as { $upper: string }).$upper).toUpperCase() : v),
    checks: {},
    now: () => new Date("2026-11-10T12:00:00Z"),
  });

  beforeEach(() => {
    const tmp = mkdtempSync(join(tmpdir(), "pf-eval-"));
    root = join(tmp, "root");
    workspace = join(tmp, "ws");
    cpSync(fileURLToPath(new URL("../../spikes/toy", import.meta.url)), root, { recursive: true });
    mkdirSync(join(root, "evals", "toy-summarizer"), { recursive: true });
    const c = { id: "scope", task: "Summarise text.json.", inputs: { "text.json": { $upper: "deposits protect cash" }, "stats.json": { words: 3 } }, expect: [{ path: "points", op: "min_items", value: 2, why: "two facts in the text" }] };
    writeFileSync(join(root, "evals", "toy-summarizer", "cases.jsonl"), `${JSON.stringify(c)}\n`);
    calls = [];
    replies = [];
  });
  afterEach(() => rmSync(join(root, ".."), { recursive: true, force: true }));

  it("flags a score whose range over repeats exceeds the spread limit, or that a repeat left out", () => {
    const run = (spread_values: unknown[]) => ({ case_id: "c", repeat: 1, pass: true, failures: [], steps_done: [], result_keys: [], observed: [], spread_values });
    const out = spreadOf({ paths: ["a", "b", "c"], max: 1 }, [run([3, 2, 4]), run([4, 4, 4]), run([3, 3, undefined])]);
    expect(out).toEqual({ widest: 2, over: ["b: 2/4/3", "c: missing"] });
  });

  it("runs each case, resolves input references, scores, and reports stability over repeats", async () => {
    replies = [reply(["a", "b"]), reply(["a"]), reply(["a", "b"], trace.slice(0, 2))];
    const report = await runEval("toy-summarizer", deps(), { repeat: 3 });
    expect(readFileSync(join(calls[0]!.stepDir, "text.json"), "utf8")).toBe('"DEPOSITS PROTECT CASH"\n');
    expect(report.runs.map((r) => [r.pass, r.failures])).toEqual([
      [true, []],
      [false, ['points min_items 2: got "1 items"']],
      [false, ["mandatory step write-title not done"]],
    ]);
    expect(report.pass_rate).toBeCloseTo(1 / 3);
    expect(report.stable).toEqual({ scope: false });
    expect(Object.keys(report.hashes)).toEqual(["agents/toy-summarizer/agent.md", "agents/toy-summarizer/playbook.md", "skills/toy-plain-summary/SKILL.md"]);
    expect(saveReport(root, report)).toMatch(/evals\/toy-summarizer\/results\/2026-11-10T1200-claude-haiku-5-5-[0-9a-f]{8}\.json$/);
  });

  it("refuses a case whose inputs do not match the agent contract", async () => {
    writeFileSync(join(root, "evals", "toy-summarizer", "cases.jsonl"), `${JSON.stringify({ id: "bad", task: "t", inputs: { "text.json": "x" }, expect: [{ path: "title", op: "matches", value: ".", why: "w" }] })}\n`);
    await expect(runEval("toy-summarizer", deps())).rejects.toThrow(/inputs \{text.json\} do not match/);
  });
});
