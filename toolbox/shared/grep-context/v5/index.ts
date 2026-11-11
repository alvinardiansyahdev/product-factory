import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export default async function run(input: { dir: string; patterns: string[]; context?: number; base?: string }, ctx: { workDir: string; outDir: string }) {
  const base = input.base ?? ctx.workDir;
  const root = join(base, input.dir);
  const ctxN = input.context ?? 2;
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p); else files.push(p);
    }
  };
  walk(root);
  const matches: any[] = [];
  for (const f of files) {
    const lines = readFileSync(f, "utf8").split("\n");
    for (const pat of input.patterns) {
      const re = new RegExp(pat, "i");
      lines.forEach((l, i) => {
        if (re.test(l)) {
          matches.push({ file: f.slice(root.length + 1), pattern: pat, line: i + 1, text: lines.slice(Math.max(0, i - ctxN), i + ctxN + 1).join("\n").slice(0, 3000) });
        }
      });
    }
  }
  return { files: files.map((f) => f.slice(root.length + 1)), matches: matches.slice(0, 200) };
}
