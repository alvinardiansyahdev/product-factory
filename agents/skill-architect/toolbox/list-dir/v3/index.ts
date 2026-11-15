import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export default async function run(input: { path: string; root?: string }, ctx: { workDir: string; outDir: string }) {
  const root = input.root ?? ctx.workDir ?? "/work";
  const start = join(root, input.path || ".");
  const files: { path: string; size: number }[] = [];
  function walk(d: string) {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else files.push({ path: relative(root, p), size: s.size });
    }
  }
  try { walk(start); } catch (e) { return { files, error: String((e as Error).message) }; }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files };
}
