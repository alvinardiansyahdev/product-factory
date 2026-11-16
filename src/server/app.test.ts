import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentInvoker } from "../core/agent-call.ts";
import { resumeRun } from "../core/runner.ts";
import { registry as toyRegistry } from "../../spikes/toy/registry.ts";
import type { AgentEvals, RunSummary, RunView, StepDetail, ToolboxView } from "./api-types.ts";
import { createApp } from "./app.ts";

const fixture = fileURLToPath(new URL("../../spikes/toy", import.meta.url));
const HOST = "127.0.0.1:4317";
const TEXT = "Freelancers lose money when clients change scope. Deposits protect cash flow.";
const TRACE = ["check-inputs", "extract-points", "write-title"].map((step) => ({ step, status: "done", evidence_ids: [] }));
const ANSWER = { status: "ok", playbook_trace: TRACE, result: { title: "Protect scope", points: ["Scope changes cost money", "Deposits protect cash flow"] } };

let tmp: string;
let root: string;
let workspace: string;
let driving: Promise<unknown>[];
let app: ReturnType<typeof createApp>;

const invoker: AgentInvoker = async (req) => {
  writeFileSync(
    join(req.stepDir, `raw-attempt-${req.attempt}.jsonl`),
    [
      { type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path: "text.json" } }] } },
      { type: "assistant", message: { content: [{ type: "text", text: "Two points found." }] } },
      { type: "result", is_error: false, duration_ms: 1234, total_cost_usd: 0.01 },
    ]
      .map((e) => JSON.stringify(e))
      .join("\n") + "\n{\"type\":\"assist",
  );
  return { kind: "ok", output: ANSWER };
};

const get = async <T>(path: string, host = HOST) => {
  const res = await app.request(path, { headers: { host } });
  return { status: res.status, body: (await res.json()) as T };
};
const post = async <T>(path: string, data: unknown, contentType = "application/json") => {
  const res = await app.request(path, { method: "POST", headers: { host: HOST, "content-type": contentType }, body: JSON.stringify(data) });
  return { status: res.status, body: (await res.json()) as T };
};
const settle = async () => {
  while (driving.length > 0) await driving.shift();
};

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "pf-web-"));
  root = join(tmp, "root");
  workspace = join(tmp, "workspace");
  cpSync(fixture, root, { recursive: true });
  writeFileSync(join(root, "flows", "toy.input.json"), JSON.stringify({ text: TEXT }));
  driving = [];
  app = createApp({
    workspace,
    roots: [{ name: "toy", dir: root, registry: async () => toyRegistry }],
    drive: (id) => void driving.push(resumeRun(id, { root, workspace, registry: toyRegistry, invokeAgent: invoker })),
    allowedHosts: [HOST],
    pollMs: 10,
  });
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

async function startToRun(): Promise<string> {
  const res = await post<{ run_id: string }>("/api/runs", { flow: "toy/toy", input: { text: TEXT } });
  expect(res.status).toBe(201);
  await settle();
  return res.body.run_id;
}

describe("web api", () => {
  it("lists flows with their example input", async () => {
    const { body } = await get<{ id: string; example_input: unknown }[]>("/api/flows");
    expect(body).toEqual([expect.objectContaining({ id: "toy/toy", example_input: { text: TEXT } })]);
  });

  it("starts a run that stops at the gate, and shows the whole flow", async () => {
    const id = await startToRun();
    const runs = await get<RunSummary[]>("/api/runs");
    expect(runs.body).toEqual([expect.objectContaining({ run_id: id, state: "waiting_for_gate", open_gate: "approve", root: "toy" })]);

    const view = (await get<RunView>(`/api/runs/${id}`)).body;
    expect(view.steps.map((s) => [s.id, s.state])).toEqual([
      ["count", "done"],
      ["summarize", "done"],
      ["approve", "awaiting_approval"],
      ["per-point", "pending"],
      ["assemble", "pending"],
    ]);
    expect(view.steps[1]?.activity_bytes).toBeGreaterThan(0);
    const summarize = view.steps[1]!;
    expect(Date.parse(summarize.started_at!)).toBeLessThanOrEqual(Date.parse(summarize.updated_at!));
    expect(view.steps[2]?.started_at).toBeDefined();
    expect(view.steps[3]?.started_at).toBeUndefined();
  });

  it("shows what an agent did, including a stream still being written", async () => {
    const id = await startToRun();
    const d = (await get<StepDetail>(`/api/runs/${id}/step?path=summarize`)).body;
    expect(d.attempts_activity).toEqual([
      {
        attempt: 1,
        events: [
          { kind: "tool", name: "Read", input: '{"file_path":"text.json"}' },
          { kind: "text", text: "Two points found." },
          { kind: "result", ok: true, seconds: 1.2, cost_usd: 0.01 },
        ],
      },
    ]);
    expect(d.output).toEqual(ANSWER.result);
    expect(d.playbook_trace).toEqual(TRACE);
  });

  it("approves an edited gate and finishes the run with the edit", async () => {
    const id = await startToRun();
    const gate = (await get<StepDetail>(`/api/runs/${id}/step?path=approve`)).body;
    expect(gate.gate).toEqual({ prompt: "Approve or edit the summary.", show: ANSWER.result });

    const edited = { title: "Edited", points: ["Only one point here"] };
    expect((await post(`/api/runs/${id}/approve`, { path: "approve", edited })).status).toBe(200);
    await settle();

    const view = (await get<RunView>(`/api/runs/${id}`)).body;
    expect(view.run.state).toBe("done");
    expect(view.steps[3]?.iterations?.map((i) => i.index)).toEqual([0]);
    const assembled = (await get<StepDetail>(`/api/runs/${id}/step?path=assemble`)).body;
    expect(assembled.output).toEqual({ title: "Edited", points: [{ point: "Only one point here", words: 4 }] });
  });

  it("rejects a gate only with a note", async () => {
    const id = await startToRun();
    expect((await post<{ error: string }>(`/api/runs/${id}/reject`, { path: "approve", note: " " })).status).toBe(400);
    expect((await post(`/api/runs/${id}/reject`, { path: "approve", note: "too vague" })).status).toBe(200);
    expect((await get<RunView>(`/api/runs/${id}`)).body.run).toMatchObject({ state: "failed", error: "approve rejected: too vague" });
  });

  it("reruns from a foreach iteration without touching the others", async () => {
    const id = await startToRun();
    await post(`/api/runs/${id}/approve`, { path: "approve" });
    await settle();
    const res = await post<{ reset: string[] }>(`/api/runs/${id}/rerun`, { path: "per-point/1/measure" });
    expect(res.body.reset).toEqual(["per-point/1/measure", "per-point (own state)", "assemble"]);
    await settle();
    expect((await get<RunView>(`/api/runs/${id}`)).body.run.state).toBe("done");
  });

  it("refuses step paths and file names that leave the run directory", async () => {
    const id = await startToRun();
    expect((await get(`/api/runs/${id}/step?path=../../etc`)).status).toBe(400);
    expect((await get(`/api/runs/${id}/file?path=count&name=..%2Frun.json`)).status).toBe(400);
    expect((await get(`/api/runs/..%2F..%2Fetc/step?path=count`)).status).toBe(400);
    const res = await app.request(`/api/runs/${id}/file?path=count&name=output.json`, { headers: { host: HOST } });
    expect(JSON.parse(await res.text())).toEqual({ words: 11 });
  });

  it("refuses foreign hosts and non-JSON writes", async () => {
    expect((await get("/api/runs", "evil.example:4317")).status).toBe(403);
    expect((await post("/api/runs", { flow: "toy/toy", input: {} }, "text/plain")).status).toBe(415);
  });

  it("streams run snapshots over SSE", async () => {
    const id = await startToRun();
    const ac = new AbortController();
    const res = await app.request(`/api/runs/${id}/events`, { headers: { host: HOST }, signal: ac.signal });
    const reader = res.body!.getReader();
    let text = "";
    while (!text.includes("\n\n")) text += new TextDecoder().decode((await reader.read()).value);
    ac.abort();
    await reader.cancel();
    expect(text.startsWith("event: snapshot\ndata: ")).toBe(true);
    const snap = JSON.parse(text.split("\n")[1]!.slice("data: ".length)) as RunView;
    expect(snap.run.open_gate).toBe("approve");
  });

  it("lists, rejects, and promotes Toolbox tools", async () => {
    rmSync(join(root, "agents", "toy-analyst", "toolbox"), { recursive: true, force: true });
    rmSync(join(root, "toolbox"), { recursive: true, force: true });
    const v1 = join(root, "agents", "toy-analyst", "toolbox", "top-words", "v1");
    mkdirSync(v1, { recursive: true });
    const manifest = {
      name: "top-words",
      version: 1,
      purpose: "Count the most frequent words",
      tags: ["words"],
      input_schema: { type: "object" },
      output_schema: { type: "object" },
      created_by: "toy-analyst",
      created_at: "2026-11-10T00:00:00.000Z",
      why_not_existing: "",
    };
    writeFileSync(join(v1, "manifest.json"), JSON.stringify(manifest));
    writeFileSync(join(v1, "index.ts"), "export default () => ({});\n");
    writeFileSync(join(v1, "index.test.ts"), "\n");
    writeFileSync(join(v1, "uses.jsonl"), `${JSON.stringify({ at: "x", agent: "toy-analyst", step_dir: "/s", ok: true, ms: 5 })}\n`);

    const view = (await get<ToolboxView>("/api/toolbox")).body;
    expect(view.tools).toEqual([expect.objectContaining({ ref: "toy-analyst/top-words@v1", status: "draft", successes: 1, runs: 1 })]);

    const detail = await get<{ code: string }>("/api/toolbox/tool?root=toy&ref=toy-analyst/top-words@v1");
    expect(detail.body.code).toContain("export default");

    expect((await post("/api/toolbox/promote", { root: "toy", ref: "toy-analyst/top-words@v1" })).status).toBe(200);
    const again = await post<{ message: string }>("/api/toolbox/promote", { root: "toy", ref: "toy-analyst/top-words@v1" });
    expect(again.body.message).toBe("toy-analyst/top-words@v1 is already shared as shared/top-words@v1");
    expect((await post("/api/toolbox/reject", { root: "toy", ref: "toy-analyst/top-words@v1", note: "wrong counts" })).status).toBe(200);
    const after = (await get<ToolboxView>("/api/toolbox")).body.tools.map((t) => [t.ref, t.status]);
    expect(after).toEqual([
      ["shared/top-words@v1", "draft"],
      ["toy-analyst/top-words@v1", "rejected"],
    ]);
  });
});

describe("labelling", () => {
  const cases = (dir: string) => readFileSync(join(dir, "evals", "toy-summarizer", "cases.jsonl"), "utf8");
  beforeEach(() => {
    mkdirSync(join(root, "evals", "toy-summarizer", "results"), { recursive: true });
    const c = { id: "scope", task: "t", inputs: { "text.json": "x", "stats.json": {} }, expect: [{ path: "title", op: "equals", value: "Old", why: "guess" }, { path: "custom", op: "check", value: null, why: "named check" }] };
    writeFileSync(join(root, "evals", "toy-summarizer", "cases.jsonl"), `${JSON.stringify(c)}\n`);
    const report = { agent: "toy-summarizer", model: "claude-haiku-5-5", started_at: "2026-11-10T00:00:00.000Z", hashes: {}, cases: 1, pass_rate: 0, stable: {}, runs: [{ case_id: "scope", repeat: 1, pass: false, failures: ['title equals "Old": got "Protect scope"'], steps_done: [], result_keys: [], observed: [["Protect scope"], []] }] };
    writeFileSync(join(root, "evals", "toy-summarizer", "results", "2026-11-10-x.json"), JSON.stringify(report));
    mkdirSync(join(root, "evals", "tiering"));
    writeFileSync(join(root, "evals", "tiering", "cases.jsonl"), '{"pmid":"1","expected":"T1"}\n');
  });

  it("shows expectations next to what the last eval observed, and saves the owner's label", async () => {
    const view = await get<AgentEvals[]>("/api/evals");
    expect(view.body.map((a) => a.agent)).toEqual(["toy-summarizer"]);
    expect(view.body[0]).toMatchObject({ agent: "toy-summarizer", latest: { pass_rate: 0, runs: 1 }, cases: [{ id: "scope", last_pass: false, expectations: [{ index: 0, value: "Old", observed: ["Protect scope"], failures: ['title equals "Old": got "Protect scope"'] }, { index: 1, op: "check" }] }] });

    expect((await post("/api/evals/label", { agent: "toy-summarizer", case_id: "scope", index: 0, value: "Protect scope", why: "owner read the text" })).status).toBe(200);
    expect(JSON.parse(cases(root)).expect[0]).toEqual({ path: "title", op: "equals", value: "Protect scope", why: "owner read the text", labelled_by: "owner" });

    expect((await post<{ error: string }>("/api/evals/label", { agent: "toy-summarizer", case_id: "scope", index: 1, value: 1, why: "x" })).body.error).toMatch(/named checks/);
    expect((await post<{ error: string }>("/api/evals/label", { agent: "../etc", case_id: "scope", index: 0, value: 1, why: "x" })).body.error).toMatch(/invalid agent/);
  });

  it("shows the case brief and the choices, and accepts only a listed choice", async () => {
    const c = { id: "pick", task: "t", brief: "A quote.", inputs: {}, expect: [{ path: "items[*].level", op: "some", value: "low", choices: ["low", "high"], why: "suggested" }] };
    writeFileSync(join(root, "evals", "toy-summarizer", "cases.jsonl"), `${JSON.stringify(c)}\n`);
    const view = await get<AgentEvals[]>("/api/evals");
    expect(view.body[0]!.cases[0]).toMatchObject({ brief: "A quote.", expectations: [{ choices: ["low", "high"] }] });
    expect((await post<{ error: string }>("/api/evals/label", { agent: "toy-summarizer", case_id: "pick", index: 0, value: "medium", why: "x" })).body.error).toMatch(/not one of the choices/);
    expect((await post("/api/evals/label", { agent: "toy-summarizer", case_id: "pick", index: 0, value: "high", why: "owner" })).status).toBe(200);
    expect(JSON.parse(cases(root)).expect[0]).toMatchObject({ value: "high", labelled_by: "owner", choices: ["low", "high"] });
  });
});
