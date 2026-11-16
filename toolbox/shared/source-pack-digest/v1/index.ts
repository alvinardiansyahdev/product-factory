import { readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
export default async function run(input: { path: string; texts_dir?: string; abstract_chars?: number; ids?: string[] }, ctx: { workDir: string; outDir: string }) {
  const raw = JSON.parse(readFileSync(input.path, "utf8"));
  let arr: any[] = Array.isArray(raw) ? raw : (raw.sources ?? []);
  if (input.ids && input.ids.length) arr = arr.filter((s) => input.ids!.includes(s.id));
  const n = input.abstract_chars ?? 250;
  const sources = arr.map((s) => {
    const authors = Array.isArray(s.authors) ? s.authors : (s.author ? [s.author] : []);
    let text_size: number | null = null;
    if (input.texts_dir) {
      const p = join(input.texts_dir, `${s.id}.md`);
      if (existsSync(p)) text_size = statSync(p).size;
    }
    const extra: Record<string, unknown> = {};
    for (const k of Object.keys(s)) {
      if (!["kind","title","ids","authors","year","venue","abstract","signals","open_access_url","metrics","id","tier","found_via"].includes(k)) {
        const v = s[k];
        extra[k] = typeof v === "string" ? v.slice(0, 200) : v;
      }
    }
    return {
      id: s.id,
      kind: s.kind ?? null,
      title: String(s.title ?? "").slice(0, 160),
      authors: authors.slice(0, 4).map((a: any) => (typeof a === "string" ? a : a?.name ?? JSON.stringify(a))),
      n_authors: authors.length,
      year: s.year ?? null,
      venue: s.venue ?? null,
      doi: s.ids?.doi ?? null,
      url: s.open_access_url ?? s.url ?? null,
      signals: s.signals ?? null,
      citations: s.metrics?.citations ?? null,
      tier: s.tier ? `${s.tier.tier}/${s.tier.by}: ${String(s.tier.reason ?? "").slice(0, 100)}` : null,
      abstract: String(s.abstract ?? "").slice(0, n),
      extra,
      text_size,
    };
  });
  return { count: sources.length, sources };
}
