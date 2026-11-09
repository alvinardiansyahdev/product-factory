import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Runs untrusted Tool code (ADR 0005). Everything that touches Podman is here, so the
// toolbox service can be tested against a fake.
export type CheckResult = { ok: true } | { ok: false; stage: "typecheck" | "tests"; log: string };
export type RunResult = { ok: true; output: unknown; ms: number } | { ok: false; error: string; ms: number };
export type RunOptions = { workDir: string; outDir: string; network: boolean };

export interface Sandbox {
  check(toolDir: string): Promise<CheckResult>;
  run(toolDir: string, input: unknown, opts: RunOptions): Promise<RunResult>;
}

const RESULT_MARKER = "__PF_TOOL_RESULT__";
const RUNTIME_FILES = ["Containerfile", "package.json", "tsconfig.json", "harness.ts"];
const LOG_LIMIT = 4000;

export const LIMITS = { memory: "512m", cpus: "1", pids: "256", checkSeconds: 120, runSeconds: 120 } as const;

// The runtime ships with this code, not with an agents root (toy roots have no runtime).
const RUNTIME_DIR = fileURLToPath(new URL("../../toolbox/runtime", import.meta.url));

export function runtimeImage(): string {
  const h = createHash("sha256");
  for (const f of RUNTIME_FILES) h.update(f).update(readFileSync(join(RUNTIME_DIR, f)));
  return `localhost/pf-toolrt:${h.digest("hex").slice(0, 12)}`;
}

export function ensureImage(): string {
  const image = runtimeImage();
  if (spawnSync("podman", ["image", "exists", image]).status === 0) return image;
  const build = spawnSync("podman", ["build", "-q", "-t", image, RUNTIME_DIR], { encoding: "utf8" });
  if (build.status !== 0) throw new Error(`building ${image} failed:\n${build.stderr.slice(-LOG_LIMIT)}`);
  return image;
}

function baseArgs(seconds: number, network: boolean): string[] {
  return [
    "run", "--rm", "-i",
    ...(network ? [] : ["--network", "none"]),
    "--memory", LIMITS.memory, "--cpus", LIMITS.cpus, "--pids-limit", LIMITS.pids,
    "--read-only", "--tmpfs", "/tmp",
    "--cap-drop", "all", "--security-opt", "no-new-privileges",
    "--userns", "keep-id",
    "--timeout", String(seconds),
  ];
}

type Exec = { code: number | null; stdout: string; stderr: string; ms: number };

function exec(args: string[], stdin: string): Promise<Exec> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn("podman", args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c: Buffer) => (stdout += c.toString("utf8")));
    child.stderr.on("data", (c: Buffer) => (stderr += c.toString("utf8")));
    child.on("error", (err) => resolve({ code: -1, stdout, stderr: `${stderr}${err.message}`, ms: Date.now() - started }));
    child.on("close", (code) => resolve({ code, stdout, stderr, ms: Date.now() - started }));
    child.stdin.end(stdin);
  });
}

const tail = (s: string) => (s.length > LOG_LIMIT ? `…${s.slice(-LOG_LIMIT)}` : s).trim();

export function podmanSandbox(): Sandbox {
  let image: string | undefined;
  const img = () => (image ??= ensureImage());
  return {
    async check(toolDir) {
      const mount = ["-v", `${toolDir}:/tool:ro`];
      const tc = await exec([...baseArgs(LIMITS.checkSeconds, false), ...mount, img(), "tsc", "-p", "/opt/rt/tsconfig.json"], "");
      if (tc.code !== 0) return { ok: false, stage: "typecheck", log: tail(tc.stdout + tc.stderr) };
      const t = await exec([...baseArgs(LIMITS.checkSeconds, false), ...mount, img(), "tsx", "--test", "/tool/index.test.ts"], "");
      if (t.code !== 0) return { ok: false, stage: "tests", log: tail(t.stdout + t.stderr) };
      return { ok: true };
    },
    async run(toolDir, input, opts) {
      mkdirSync(opts.outDir, { recursive: true });
      const args = [
        ...baseArgs(LIMITS.runSeconds, opts.network),
        "-v", `${toolDir}:/tool:ro`, "-v", `${opts.workDir}:/work:ro`, "-v", `${opts.outDir}:/out`,
        img(), "tsx", "/opt/rt/harness.ts",
      ];
      const r = await exec(args, JSON.stringify(input ?? null));
      const line = r.stdout.split("\n").find((l) => l.startsWith(RESULT_MARKER));
      if (r.code !== 0 || !line) {
        const why = r.code === 255 || /timeout/i.test(r.stderr) ? `timed out or was killed (limit ${LIMITS.runSeconds}s)` : `exit ${r.code}`;
        return { ok: false, error: `tool failed (${why}):\n${tail(r.stderr)}`, ms: r.ms };
      }
      try {
        return { ok: true, output: JSON.parse(line.slice(RESULT_MARKER.length)), ms: r.ms };
      } catch {
        return { ok: false, error: "tool printed an unparseable result", ms: r.ms };
      }
    },
  };
}
