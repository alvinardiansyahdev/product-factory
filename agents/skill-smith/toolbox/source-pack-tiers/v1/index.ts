import { readFileSync } from "node:fs";
export default async function run(input: { path: string }, ctx: { workDir: string; outDir: string }) {
  const raw = JSON.parse(readFileSync(input.path, "utf8"));
  const arr: any[] = Array.isArray(raw) ? raw : (raw.sources ?? []);
  return {
    sources: arr.map((s) => ({
      id: s.id,
      tier: s.tier?.tier ?? null,
      kind: s.kind ?? null,
      title: String(s.title ?? "").slice(0, 90),
      excluded: s.excluded ?? s.status ?? null,
    })),
  };
}
