import { readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
export default async function run(input: { path: string; texts_dir?: string; abstract_chars?: number; ids?: string[]; compact?: boolean }, ctx: { workDir: string; outDir: string }) {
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
  if (input.compact) {
    const lines = sources.map((s) => {
      const sig = s.signals ? [...((s.signals as any).pubmed_types ?? []), (s.signals as any).openalex_type].filter(Boolean).join(",") : "";
      const ex = Object.keys(s.extra).length ? " | " + Object.entries(s.extra).map(([k, v]) => `${k}=${typeof v === "string" ? v.slice(0, 80) : JSON.stringify(v).slice(0, 80)}`).join("; ") : "";
      return `${s.id} | ${s.kind} | ${s.title} | ${s.authors.slice(0, 2).join("; ")}${s.n_authors > 2 ? " +" + (s.n_authors - 2) : ""} | ${s.year} | ${s.venue} | ${sig} | cit=${s.citations} | ${s.tier} | txt=${s.text_size}${ex}${n > 0 ? " | " + s.abstract : ""}`;
    });
    return { count: lines.length, lines };
  }
  return { count: sources.length, sources };
}
