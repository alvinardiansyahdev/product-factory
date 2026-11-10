import { spawn } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { claudeInvoker } from "./agent-call.ts";
import type { Registry } from "./registry.ts";
import type { RunnerDeps } from "./runner.ts";
import { RunStore } from "./state.ts";

export const CODE_ROOT = fileURLToPath(new URL("../..", import.meta.url));

export async function loadRegistry(root: string): Promise<Registry> {
  const path = resolve(root, "registry.ts");
  if (!existsSync(path)) throw new Error(`no registry.ts in ${root}`);
  return ((await import(pathToFileURL(path).href)) as { registry: Registry }).registry;
}

export async function depsFor(root: string, workspace: string): Promise<RunnerDeps> {
  return { root, workspace, registry: await loadRegistry(root), invokeAgent: claudeInvoker };
}

// Drives a run in its own detached `pf resume` process, so the run outlives whoever started
// it (web server, slash command, terminal). Output goes to runs/<id>/driver.log.
export function spawnDriver(workspace: string, runId: string): number {
  const store = RunStore.open(workspace, runId);
  const holder = store.lockHolder();
  if (holder !== undefined) throw new Error(`run ${runId} is already being driven by process ${holder}`);
  const log = openSync(join(store.dir, "driver.log"), "a");
  const child = spawn(process.execPath, ["--import", "tsx", join(CODE_ROOT, "src", "cli.ts"), "resume", runId], {
    cwd: CODE_ROOT,
    env: { ...process.env, PF_WORKSPACE: workspace },
    detached: true,
    stdio: ["ignore", log, log],
  });
  if (child.pid === undefined) throw new Error(`could not start a driver for ${runId}`);
  store.claimLock(child.pid);
  child.unref();
  return child.pid;
}
