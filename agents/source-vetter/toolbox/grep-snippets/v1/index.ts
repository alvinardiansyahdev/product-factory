import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, isAbsolute } from "node:path";

export default async function run(input: { dir: string; patterns: string[]; window?: number; max_per_file?: number; files?: string[] }, ctx: { workDir: string; outDir: string }) {
  const root = isAbsolute(input.dir) ? input.dir : join(ctx.workDir, input.dir);
  const w = input.window ?? 120;
  const cap = input.max_per_file ?? 3;
  let names = readdirSync(root).filter((n) => statSync(join(root, n)).isFile()).sort();
  if (input.files && input.files.length) names = names.filter((n) => input.files!.some((f) => n === f || n.startsWith(f)));
  const results: { file: string; snippets: string[] }[] = [];
  for (const n of names) {
    const text = readFileSync(join(root, n), "utf8");
    const snippets: string[] = [];
    for (const p of input.patterns) {
      const re = new RegExp(p, "gi");
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null && snippets.length < cap) {
        const s = Math.max(0, m.index - w);
        const e = Math.min(text.length, m.index + m[0].length + w);
        snippets.push(text.slice(s, e).replace(/\s+/g, " "));
        if (m[0].length === 0) re.lastIndex++;
      }
      if (snippets.length >= cap) break;
    }
    if (snippets.length) results.push({ file: n, snippets });
  }
  return { results };
}
