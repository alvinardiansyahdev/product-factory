import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ref, type ToolVersion } from "./model.ts";
import { ensureImage } from "./sandbox.ts";
import { CANDIDATES_FILE } from "./service.ts";
import { allPrivateShelves, listVersions, privateShelf, readSource, register, rejectVersion, sharedShelf, stage } from "./store.ts";

// User-side Toolbox management behind `pf toolbox …`.

export function findTool(root: string, toolRef: string): ToolVersion {
  const m = /^([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]*)(?:@v(\d+))?$/.exec(toolRef);
  if (!m) throw new Error(`expected <agent|shared>/<tool>[@v<N>], got '${toolRef}'`);
  const [, owner, name, version] = m;
  const shelf = owner === "shared" ? sharedShelf(root) : privateShelf(root, owner!);
  const versions = listVersions(shelf).filter((v) => v.manifest.name === name);
  const v = version ? versions.find((x) => x.manifest.version === Number(version)) : versions.sort((a, b) => b.manifest.version - a.manifest.version)[0];
  if (!v) throw new Error(`no tool ${toolRef}`);
  return v;
}

export function listTools(root: string): string[] {
  const rows = [sharedShelf(root), ...allPrivateShelves(root)].flatMap(listVersions);
  if (rows.length === 0) return ["(no tools yet)"];
  return rows
    .sort((a, b) => ref(a).localeCompare(ref(b), undefined, { numeric: true }))
    .map((v) => `${ref(v).padEnd(44)} ${v.status.padEnd(8)} runs_ok=${String(v.successes).padEnd(3)} ${v.hash}  ${v.manifest.purpose}`);
}

export function rejectTool(root: string, toolRef: string, note: string): string {
  const v = findTool(root, toolRef);
  rejectVersion(v, note, new Date().toISOString());
  return `rejected ${ref(v)}; agents now get the previous usable version, if any`;
}

// The shared version made from this private version, if it was promoted before.
const sharedCopy = (root: string, v: ToolVersion) => listVersions(sharedShelf(root)).find((s) => s.manifest.based_on === ref(v));

// Copies a private Tool version to the shared shelf as that shared Tool's next version.
// Promoting the same version again changes nothing.
export function promoteTool(root: string, toolRef: string): string {
  const v = findTool(root, toolRef);
  if (v.shelf.kind === "shared") throw new Error(`${ref(v)} is already shared`);
  if (v.status === "rejected") throw new Error(`${ref(v)} is rejected`);
  const done = sharedCopy(root, v);
  if (done) return `${ref(v)} is already shared as ${ref(done)}`;
  const shared = sharedShelf(root);
  const manifest = { ...v.manifest, based_on: ref(v), created_at: new Date().toISOString() };
  const staged = stage(shared, { manifest, ...readSource(v) });
  return `promoted ${ref(v)} -> ${ref(register(shared, staged, manifest))}`;
}

export type CandidateGroup = { tool: string; wanted_by: string[]; needs: string[] };

export function candidateGroups(root: string): CandidateGroup[] {
  const file = join(root, ...CANDIDATES_FILE);
  if (!existsSync(file)) return [];
  const seen = new Map<string, { wanted_by: Set<string>; needs: Set<string> }>();
  for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
    const c = JSON.parse(line) as { tool: string; wanted_by: string; need: string };
    const e = seen.get(c.tool) ?? { wanted_by: new Set(), needs: new Set() };
    e.wanted_by.add(c.wanted_by);
    e.needs.add(c.need);
    seen.set(c.tool, e);
  }
  // A candidate whose latest version is already shared is no longer waiting.
  const waiting = (tool: string) => {
    try {
      return !sharedCopy(root, findTool(root, tool));
    } catch {
      return true;
    }
  };
  return [...seen].filter(([tool]) => waiting(tool)).map(([tool, e]) => ({ tool, wanted_by: [...e.wanted_by], needs: [...e.needs] }));
}

export function promotionCandidates(root: string): string[] {
  const groups = candidateGroups(root);
  if (groups.length === 0) return ["(no candidates)"];
  return groups.map((g) => `${g.tool}  wanted by ${g.wanted_by.join(", ")}  needs: ${g.needs.map((n) => JSON.stringify(n)).join("; ")}\n  approve with: pf toolbox promote ${g.tool}`);
}

export const buildImage = () => `image ready: ${ensureImage()}`;
