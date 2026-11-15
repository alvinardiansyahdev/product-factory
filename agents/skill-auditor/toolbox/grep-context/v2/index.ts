import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export default async function run(input: { dir: string; patterns: string[]; context?: number; base?: string; files?: string[]; window?: number }, ctx: { workDir: string; outDir: string }) {
  const base = input.base ?? ctx.workDir;
  const root = join(base, input.dir);
  const ctxN = input.context ?? 0;
  const all: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p); else all.push(p);
    }
  };
  walk(root);
  const rel = (f: string) => f.slice(root.length + 1);
  const chosen = input.files && input.files.length ? all.filter((f) => input.files!.includes(rel(f))) : all;
  const matches: any[] = [];
  for (const f of chosen) {
    const lines = readFileSync(f, "utf8").split("\n");
    for (const pat of input.patterns) {
      const re = new RegExp(pat, "i");
      lines.forEach((l, i) => {
        const m = re.exec(l);
        if (m) {
          let text: string;
          if (input.window && input.window > 0) {
            const s = Math.max(0, m.index - input.window);
            const e = Math.min(l.length, m.index + m[0].length + input.window);
            text = l.slice(s, e);
          } else {
            text = lines.slice(Math.max(0, i - ctxN), i + ctxN + 1).join("\n").slice(0, 3000);
          }
          matches.push({ file: rel(f), pattern: pat, line: i + 1, text });
        }
      });
    }
  }
  return { files: all.map(rel), matches: matches.slice(0, 200) };
}
