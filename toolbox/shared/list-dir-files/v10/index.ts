import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, isAbsolute } from "node:path";

export default async function run(input: { dir: string; preview_chars?: number }, ctx: { workDir: string; outDir: string }) {
  const base = isAbsolute(input.dir) ? input.dir : join(ctx.workDir, input.dir);
  const n = input.preview_chars ?? 200;
  const files = readdirSync(base).sort().map((name) => {
    const p = join(base, name);
    const st = statSync(p);
    let preview = "";
    if (st.isFile() && n > 0) {
      preview = readFileSync(p, "utf8").slice(0, n).replace(/\s+/g, " ");
    }
    return { name, size: st.size, preview };
  });
  return { files };
}
