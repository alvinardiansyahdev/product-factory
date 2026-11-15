import { promises as fs } from "node:fs";
import * as p from "node:path";
export default async function run(input: { path: string }, _ctx: { workDir: string; outDir: string }) {
  const files: { path: string; size: number }[] = [];
  async function walk(d: string): Promise<void> {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      const f = p.join(d, e.name);
      if (e.isDirectory()) await walk(f);
      else files.push({ path: p.relative(input.path, f), size: (await fs.stat(f)).size });
    }
  }
  try { await fs.stat(input.path); } catch { return { exists: false, files }; }
  await walk(input.path);
  return { exists: true, files };
}
