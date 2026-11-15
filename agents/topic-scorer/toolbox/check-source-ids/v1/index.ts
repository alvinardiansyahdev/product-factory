import { readFileSync } from "node:fs";
export default async function run(input: { path: string; ids: string[] }, ctx: { workDir: string; outDir: string }) {
  const raw = JSON.parse(readFileSync(input.path, "utf8"));
  const arr: any[] = Array.isArray(raw) ? raw : (raw.sources ?? []);
  const byId = new Map<string, any>();
  for (const s of arr) byId.set(String(s.id), s);
  const missing: string[] = [];
  const found: any[] = [];
  for (const id of Array.from(new Set(input.ids))) {
    const s = byId.get(id);
    if (!s) { missing.push(id); continue; }
    found.push({ id, tier: s.tier?.tier ?? null, excluded: s.excluded ?? null, kind: s.kind ?? null, title: String(s.title ?? "").slice(0, 60) });
  }
  return { total_in_file: arr.length, missing, found };
}
