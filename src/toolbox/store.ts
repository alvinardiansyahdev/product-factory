import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Manifest, TOOL_FILES, hashTool, statusOf, type Shelf, type ToolUse, type ToolVersion } from "./model.ts";

const USES = "uses.jsonl";
const REJECTED = "rejected.json";

export const privateShelf = (root: string, agent: string): Shelf => ({ kind: "private", agent, dir: join(root, "agents", agent, "toolbox") });
export const sharedShelf = (root: string): Shelf => ({ kind: "shared", dir: join(root, "toolbox", "shared") });

export function allPrivateShelves(root: string): Shelf[] {
  const agentsDir = join(root, "agents");
  if (!existsSync(agentsDir)) return [];
  return readdirSync(agentsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(agentsDir, d.name, "agent.md")))
    .map((d) => privateShelf(root, d.name));
}

const subdirs = (dir: string) =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name) : [];

export function readVersion(shelf: Shelf, dir: string): ToolVersion {
  const raw = {
    manifest: readFileSync(join(dir, TOOL_FILES.manifest), "utf8"),
    code: readFileSync(join(dir, TOOL_FILES.code), "utf8"),
    tests: readFileSync(join(dir, TOOL_FILES.tests), "utf8"),
  };
  const manifest = Manifest.parse(JSON.parse(raw.manifest));
  const usesPath = join(dir, USES);
  const uses: ToolUse[] = existsSync(usesPath)
    ? readFileSync(usesPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as ToolUse)
    : [];
  return { shelf, manifest, dir, hash: hashTool(raw), ...statusOf(uses, existsSync(join(dir, REJECTED))) };
}

export function listVersions(shelf: Shelf): ToolVersion[] {
  return subdirs(shelf.dir).flatMap((name) =>
    subdirs(join(shelf.dir, name))
      .filter((v) => /^v\d+$/.test(v))
      .map((v) => readVersion(shelf, join(shelf.dir, name, v))),
  );
}

// Newest version of each Tool that the user has not rejected.
export function latestUsable(versions: ToolVersion[]): ToolVersion[] {
  const best = new Map<string, ToolVersion>();
  for (const v of versions) {
    if (v.status === "rejected") continue;
    const cur = best.get(v.manifest.name);
    if (!cur || v.manifest.version > cur.manifest.version) best.set(v.manifest.name, v);
  }
  return [...best.values()];
}

export function readSource(v: ToolVersion): { code: string; tests: string } {
  return { code: readFileSync(join(v.dir, TOOL_FILES.code), "utf8"), tests: readFileSync(join(v.dir, TOOL_FILES.tests), "utf8") };
}

// A proposal is written to a staging dir, tested there, and only then moved into place.
export function stage(shelf: Shelf, files: { manifest: Manifest; code: string; tests: string }): string {
  const dir = join(shelf.dir, ".staging", `${files.manifest.name}-${randomBytes(4).toString("hex")}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, TOOL_FILES.manifest), `${JSON.stringify(files.manifest, null, 2)}\n`);
  writeFileSync(join(dir, TOOL_FILES.code), files.code);
  writeFileSync(join(dir, TOOL_FILES.tests), files.tests);
  return dir;
}

export const discardStaged = (dir: string) => rmSync(dir, { recursive: true, force: true });

// Moves a tested staging dir to the next free v<N>. Renaming onto an existing version dir fails
// because it is never empty, so two concurrent proposals can never take the same number. The
// manifest's version is rewritten to match the number actually taken.
export function register(shelf: Shelf, stagedDir: string, manifest: Manifest): ToolVersion {
  const toolDir = join(shelf.dir, manifest.name);
  mkdirSync(toolDir, { recursive: true });
  for (let attempt = 0; attempt < 20; attempt++) {
    const taken = subdirs(toolDir).filter((v) => /^v\d+$/.test(v)).map((v) => Number(v.slice(1)));
    const version = Math.max(0, ...taken) + 1;
    writeFileSync(join(stagedDir, TOOL_FILES.manifest), `${JSON.stringify({ ...manifest, version }, null, 2)}\n`);
    try {
      renameSync(stagedDir, join(toolDir, `v${version}`));
      return readVersion(shelf, join(toolDir, `v${version}`));
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOTEMPTY" && code !== "EEXIST") throw err;
    }
  }
  throw new Error(`could not allocate a version for ${manifest.name}`);
}

export function recordUse(v: ToolVersion, use: ToolUse): void {
  appendFileSync(join(v.dir, USES), `${JSON.stringify(use)}\n`);
}

export function rejectVersion(v: ToolVersion, note: string, at: string): void {
  writeFileSync(join(v.dir, REJECTED), `${JSON.stringify({ at, note }, null, 2)}\n`);
}
