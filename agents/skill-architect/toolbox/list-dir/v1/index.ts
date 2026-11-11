import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export default async function run(input: { path: string; root?: string }, ctx: { workDir: string; outDir: string }) {
  const base = input.root ?? ctx.workDir;
  const files: { path: string; size: number }[] = [];
  const walk = (rel: string) => {
    const abs = join(base, rel);
    const st = statSync(abs);
    if (st.isDirectory()) {
      for (const e of readdirSync(abs)) walk(rel ? join(rel, e) : e);
    } else files.push({ path: rel, size: st.size });
  };
  walk(input.path);
  return { files };
}
