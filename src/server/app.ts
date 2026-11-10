import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { claudeInvoker } from "../core/agent-call.ts";
import { decideGate, rerunFrom, startRun } from "../core/runner.ts";
import { RunStore } from "../core/state.ts";
import { evalsView, setLabel } from "../core/labels.ts";
import { promoteTool, rejectTool } from "../toolbox/admin.ts";
import { flowPath, listFlows, listRuns, runView, STEP_PATH, stepDetail, stepFile, toolboxView, toolDetail, type Root } from "./views.ts";

export type AppDeps = {
  workspace: string;
  roots: Root[];
  // Starts driving a run outside the request (a detached process in production).
  drive: (runId: string) => void;
  allowedHosts: string[];
  pollMs?: number;
};

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const StepPathBody = z.string().regex(STEP_PATH);
const StartBody = z.strictObject({ flow: z.string(), input: z.unknown() });
const ApproveBody = z.strictObject({ path: StepPathBody, edited: z.unknown().optional(), note: z.string().optional() });
const RejectBody = z.strictObject({ path: StepPathBody, note: z.string().trim().min(1, "a note is required") });
const PathBody = z.strictObject({ path: StepPathBody });
const ToolBody = z.strictObject({ root: z.string(), ref: z.string() });
const ToolRejectBody = ToolBody.extend({ note: z.string().trim().min(1, "a note is required") });
const LabelBody = z.strictObject({ agent: z.string(), case_id: z.string(), index: z.number().int().min(0), value: z.unknown(), why: z.string() });

async function body<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error));
  return parsed.data;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  const pollMs = deps.pollMs ?? 400;

  const runId = (c: Context) => {
    const id = c.req.param("id") ?? "";
    if (!RUN_ID.test(id)) throw new Error(`invalid run id '${id}'`);
    return id;
  };
  const root = (name: string) => {
    const r = deps.roots.find((x) => x.name === name);
    if (!r) throw new Error(`unknown root '${name}'`);
    return r;
  };
  const driveIfIdle = (id: string) => {
    if (RunStore.open(deps.workspace, id).lockHolder() === undefined) deps.drive(id);
  };

  // The server only listens on loopback, but a web page in the browser can still reach it.
  // Checking Host stops DNS rebinding; requiring JSON on writes forces a CORS preflight,
  // which this server never answers, so other sites cannot post to it.
  app.use("*", async (c, next) => {
    if (!deps.allowedHosts.includes(c.req.header("host") ?? "")) return c.json({ error: "forbidden host" }, 403);
    if (c.req.method !== "GET" && !(c.req.header("content-type") ?? "").startsWith("application/json")) {
      return c.json({ error: "writes must be application/json" }, 415);
    }
    await next();
  });

  // Errors here are the caller's (unknown run, gate not open, bad body); the message says which.
  app.onError((err, c) => c.json({ error: err.message }, 400));

  // Sends a fresh snapshot whenever it differs from the last one sent.
  const snapshots = (c: Context, compute: () => unknown) =>
    streamSSE(c, async (stream) => {
      let last = "";
      while (!stream.aborted && !stream.closed) {
        let data: string;
        try {
          data = JSON.stringify(compute());
        } catch (e) {
          data = JSON.stringify({ error: (e as Error).message });
        }
        if (data !== last) {
          await stream.writeSSE({ event: "snapshot", data });
          last = data;
        }
        await stream.sleep(pollMs);
      }
    });

  // Eval cases and labels live in the main root only.
  const mainRoot = () => (deps.roots.find((r) => r.name === "main") ?? deps.roots[0]!).dir;
  app.get("/api/evals", (c) => c.json(evalsView(mainRoot())));
  app.post("/api/evals/label", async (c) => {
    const b = await body(c, LabelBody);
    setLabel(mainRoot(), { agent: b.agent, case_id: b.case_id, index: b.index, value: b.value, why: b.why });
    return c.json({ ok: true });
  });

  app.get("/api/flows", (c) => c.json(listFlows(deps.roots)));
  app.get("/api/runs", (c) => c.json(listRuns(deps.workspace, deps.roots)));
  app.get("/api/events", (c) => snapshots(c, () => listRuns(deps.workspace, deps.roots)));

  app.post("/api/runs", async (c) => {
    const b = await body(c, StartBody);
    const { root: r, path } = flowPath(deps.roots, b.flow);
    const id = startRun(path, b.input, { root: r.dir, workspace: deps.workspace, registry: await r.registry(), invokeAgent: claudeInvoker });
    deps.drive(id);
    return c.json({ run_id: id }, 201);
  });

  app.get("/api/runs/:id", (c) => c.json(runView(deps.workspace, runId(c), deps.roots)));
  app.get("/api/runs/:id/events", (c) => {
    const id = runId(c);
    return snapshots(c, () => runView(deps.workspace, id, deps.roots));
  });
  app.get("/api/runs/:id/step", (c) => c.json(stepDetail(deps.workspace, runId(c), c.req.query("path") ?? "")));
  app.get("/api/runs/:id/file", (c) => c.text(stepFile(deps.workspace, runId(c), c.req.query("path") ?? "", c.req.query("name") ?? "")));

  app.post("/api/runs/:id/resume", (c) => {
    const id = runId(c);
    const holder = RunStore.open(deps.workspace, id).lockHolder();
    if (holder !== undefined) throw new Error(`run is already being driven by process ${holder}`);
    deps.drive(id);
    return c.json({ ok: true });
  });

  app.post("/api/runs/:id/approve", async (c) => {
    const id = runId(c);
    const b = await body(c, ApproveBody);
    decideGate({ workspace: deps.workspace }, id, b.path, {
      approve: true,
      ...(b.edited !== undefined ? { edited: b.edited } : {}),
      ...(b.note ? { note: b.note } : {}),
    });
    driveIfIdle(id);
    return c.json({ ok: true });
  });

  app.post("/api/runs/:id/reject", async (c) => {
    const b = await body(c, RejectBody);
    decideGate({ workspace: deps.workspace }, runId(c), b.path, { approve: false, note: b.note });
    return c.json({ ok: true });
  });

  app.post("/api/runs/:id/rerun", async (c) => {
    const id = runId(c);
    const b = await body(c, PathBody);
    const holder = RunStore.open(deps.workspace, id).lockHolder();
    if (holder !== undefined) throw new Error(`run is being driven by process ${holder}; wait for it to stop`);
    const reset = rerunFrom({ workspace: deps.workspace }, id, b.path);
    deps.drive(id);
    return c.json({ reset });
  });

  app.get("/api/toolbox", (c) => c.json(toolboxView(deps.roots)));
  app.get("/api/toolbox/tool", (c) => c.json(toolDetail(root(c.req.query("root") ?? ""), c.req.query("ref") ?? "")));
  app.post("/api/toolbox/reject", async (c) => {
    const b = await body(c, ToolRejectBody);
    return c.json({ message: rejectTool(root(b.root).dir, b.ref, b.note) });
  });
  app.post("/api/toolbox/promote", async (c) => {
    const b = await body(c, ToolBody);
    return c.json({ message: promoteTool(root(b.root).dir, b.ref) });
  });

  return app;
}
