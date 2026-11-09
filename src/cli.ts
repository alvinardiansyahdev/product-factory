// pf — product-factory runner CLI.
//   pf run <flow.yaml> --input <file.json | inline JSON> [--root <dir>]
//   pf resume <runId> [--allow-drift]
//   pf status <runId>
//   pf approve <runId> <stepPath> [--edited <file.json>] [--note <text>]
//   pf reject <runId> <stepPath> --note <text>
//   pf rerun <runId> <stepPath>
//   pf toolbox list | candidates | build-image [--root <dir>]
//   pf toolbox reject <agent|shared>/<tool>[@vN] --note <text> [--root <dir>]
//   pf toolbox promote <agent>/<tool>[@vN] [--root <dir>]
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { claudeInvoker } from "./core/agent-call.ts";
import type { Registry } from "./core/registry.ts";
import { decideGate, rerunFrom, resumeRun, startRun, type RunnerDeps } from "./core/runner.ts";
import { RunStore } from "./core/state.ts";
import { buildImage, listTools, promoteTool, promotionCandidates, rejectTool } from "./toolbox/admin.ts";

const repo = fileURLToPath(new URL("..", import.meta.url));
const workspace = resolve(process.env.PF_WORKSPACE ?? `${repo}/workspace`);

async function depsFor(root: string): Promise<RunnerDeps> {
  const registryPath = resolve(root, "registry.ts");
  if (!existsSync(registryPath)) throw new Error(`no registry.ts in ${root}`);
  const mod = (await import(pathToFileURL(registryPath).href)) as { registry: Registry };
  return { root, workspace, registry: mod.registry, invokeAgent: claudeInvoker };
}

function readJsonArg(value: string): unknown {
  return JSON.parse(existsSync(value) ? readFileSync(value, "utf8") : value);
}

function printStatus(runId: string): void {
  const store = RunStore.open(workspace, runId);
  const run = store.run();
  console.log(`run ${run.run_id}  flow=${run.flow}  state=${run.state}${run.error ? `  error=${run.error}` : ""}`);
  if (run.resume_after) console.log(`resume after ${run.resume_after}`);
  for (const path of store.knownStepPaths()) {
    const s = store.status(path);
    console.log(`  ${s.state.padEnd(17)} ${path}${s.attempts > 1 ? `  (attempts ${s.attempts})` : ""}${s.error ? `  ${s.error}` : ""}`);
  }
  if (run.state === "waiting_for_gate") console.log(`\nreview steps/<gate>/show.json, then: pf approve ${runId} <gate> [--edited file.json]`);
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      input: { type: "string" },
      root: { type: "string" },
      edited: { type: "string" },
      note: { type: "string" },
      "allow-drift": { type: "boolean" },
    },
  });
  const [command, a, b] = positionals;
  switch (command) {
    case "run": {
      if (!a || !values.input) throw new Error("usage: pf run <flow.yaml> --input <file|json> [--root dir]");
      const deps = await depsFor(resolve(values.root ?? repo));
      const runId = startRun(a, readJsonArg(values.input), deps);
      console.log(`started ${runId}`);
      await resumeRun(runId, deps);
      printStatus(runId);
      return;
    }
    case "resume": {
      if (!a) throw new Error("usage: pf resume <runId>");
      const run = RunStore.open(workspace, a).run();
      await resumeRun(a, await depsFor(run.root), { allowDrift: values["allow-drift"] ?? false });
      printStatus(a);
      return;
    }
    case "status":
      if (!a) throw new Error("usage: pf status <runId>");
      printStatus(a);
      return;
    case "approve": {
      if (!a || !b) throw new Error("usage: pf approve <runId> <stepPath> [--edited file] [--note text]");
      decideGate({ workspace }, a, b, {
        approve: true,
        ...(values.edited ? { edited: readJsonArg(values.edited) } : {}),
        ...(values.note ? { note: values.note } : {}),
      });
      console.log(`approved ${b}; continue with: pf resume ${a}`);
      return;
    }
    case "reject":
      if (!a || !b || !values.note) throw new Error("usage: pf reject <runId> <stepPath> --note <text>");
      decideGate({ workspace }, a, b, { approve: false, note: values.note });
      console.log(`rejected ${b}`);
      return;
    case "rerun":
      if (!a || !b) throw new Error("usage: pf rerun <runId> <stepPath>");
      console.log(`reset: ${rerunFrom({ workspace }, a, b).join(", ")}\ncontinue with: pf resume ${a}`);
      return;
    case "toolbox": {
      const root = resolve(values.root ?? repo);
      const out =
        a === "list" ? listTools(root)
        : a === "candidates" ? promotionCandidates(root)
        : a === "build-image" ? [buildImage()]
        : a === "reject" && b && values.note ? [rejectTool(root, b, values.note)]
        : a === "promote" && b ? [promoteTool(root, b)]
        : undefined;
      if (!out) throw new Error("usage: pf toolbox list | candidates | build-image | reject <ref> --note <text> | promote <ref>");
      console.log(out.join("\n"));
      return;
    }
    default:
      throw new Error("commands: run, resume, status, approve, reject, rerun, toolbox");
  }
}

main().catch((e: unknown) => {
  console.error(`pf: ${(e as Error).message}`);
  process.exit(1);
});
