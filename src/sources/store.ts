import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { Source, SourceText, type SourceCandidate, type SourceIds, type TierDecision, type TierSignals } from "./model.ts";
import { classifyTier } from "./tiering.ts";

// Tier decisions made by these deciders survive later merges; rule/heuristic ones are recomputed.
// "gen0" is the hand vetting done while building generation-0 forge Skills.
const KEPT_DECIDERS = new Set(["owner", "vetter", "gen0"]);

export function normUrl(u: string): string {
  try {
    const url = new URL(u);
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|si$)/i.test(k)) url.searchParams.delete(k);
    url.hash = u.includes("#comments") ? "#comments" : "";
    return `${url.host.replace(/^www\.|^m\./, "")}${url.pathname.replace(/\/+$/, "")}${url.search}${url.hash}`.toLowerCase();
  } catch {
    return u.trim().toLowerCase();
  }
}

export const normTitle = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

function keysOf(ids: SourceIds): string[] {
  const k: string[] = [];
  if (ids.doi) k.push(`doi:${ids.doi.toLowerCase()}`);
  if (ids.pmid) k.push(`pmid:${ids.pmid}`);
  if (ids.pmcid) k.push(`pmcid:${ids.pmcid.toUpperCase()}`);
  if (ids.openalex) k.push(`openalex:${ids.openalex.toUpperCase()}`);
  if (ids.s2) k.push(`s2:${ids.s2}`);
  if (ids.youtube) k.push(`youtube:${ids.youtube}`);
  if (ids.url) k.push(`url:${normUrl(ids.url)}`);
  if (ids.file) k.push(`file:${ids.file}`);
  return k;
}

const union = (a: readonly string[] = [], b: readonly string[] = []) => [...new Set([...a, ...b])];

function mergeSignals(a: TierSignals, b: TierSignals): TierSignals {
  const pubmed_types = union(a.pubmed_types, b.pubmed_types);
  const s2_types = union(a.s2_types, b.s2_types);
  const openalex_type = a.openalex_type ?? b.openalex_type;
  const crossref_type = a.crossref_type ?? b.crossref_type;
  return {
    ...(pubmed_types.length ? { pubmed_types } : {}),
    ...(s2_types.length ? { s2_types } : {}),
    ...(openalex_type ? { openalex_type } : {}),
    ...(crossref_type ? { crossref_type } : {}),
    ...(a.retracted || b.retracted ? { retracted: true } : {}),
  };
}

export type AddResult = { id: string; created: boolean };

// One Source Pack's (or library's) registry: sources.json plus text/<id>.json full texts.
export class SourceRegistry {
  private sources: Source[];
  private index = new Map<string, string>();

  private readonly file: string;
  private readonly textDir: string;

  // A Skill keeps its Source Pack as source-pack.json in git and its full texts outside git.
  constructor(
    readonly dir: string,
    opts: { file?: string; textDir?: string } = {},
  ) {
    this.file = join(dir, opts.file ?? "sources.json");
    this.textDir = opts.textDir ?? join(dir, "text");
    const file = this.file;
    this.sources = existsSync(file) ? z.array(Source).parse(JSON.parse(readFileSync(file, "utf8"))) : [];
    for (const s of this.sources) this.indexSource(s);
  }

  list(): readonly Source[] {
    return this.sources;
  }

  get(id: string): Source | undefined {
    return this.sources.find((s) => s.id === id);
  }

  private indexSource(s: Source) {
    for (const k of keysOf(s.ids)) if (!this.index.has(k)) this.index.set(k, s.id);
  }

  private findMatch(c: SourceCandidate): Source | undefined {
    for (const k of keysOf(c.ids)) {
      const id = this.index.get(k);
      if (id) return this.get(id);
    }
    // Same work without a shared identifier: long identical titles a year or less apart.
    const t = normTitle(c.title);
    if (t.length < 30) return undefined;
    return this.sources.find((s) => s.kind === c.kind && normTitle(s.title) === t && (!s.year || !c.year || Math.abs(s.year - c.year) <= 1));
  }

  private retier(s: Source): Source {
    if (KEPT_DECIDERS.has(s.tier.by)) return s;
    const { exclude, ...tier } = classifyTier(s);
    const { excluded_reason: _old, ...rest } = s;
    return { ...rest, tier, ...(exclude ? { excluded_reason: exclude } : {}) };
  }

  add(c: SourceCandidate): AddResult {
    const existing = this.findMatch(c);
    if (!existing) {
      const id = `S${String(this.sources.length + 1).padStart(3, "0")}`;
      const { found_via, ...rest } = c;
      const s = this.retier({ ...rest, id, found_via: [found_via], tier: { tier: "T5", reason: "pending", by: "rule" } });
      this.sources.push(Source.parse(s));
      this.indexSource(s);
      return { id, created: true };
    }
    const metrics = { ...existing.metrics };
    for (const [k, v] of Object.entries(c.metrics ?? {})) if (v !== undefined) metrics[k as keyof typeof metrics] = Math.max(v, metrics[k as keyof typeof metrics] ?? 0);
    const abstract = (c.abstract?.length ?? 0) > (existing.abstract?.length ?? 0) ? c.abstract : existing.abstract;
    const merged = this.retier({
      ...existing,
      ids: { ...c.ids, ...existing.ids },
      authors: existing.authors.length >= c.authors.length ? existing.authors : c.authors,
      ...(existing.year ?? c.year ? { year: existing.year ?? c.year } : {}),
      ...(existing.venue ?? c.venue ? { venue: existing.venue ?? c.venue } : {}),
      ...(abstract ? { abstract } : {}),
      signals: mergeSignals(existing.signals, c.signals),
      ...(existing.open_access_url ?? c.open_access_url ? { open_access_url: existing.open_access_url ?? c.open_access_url } : {}),
      ...(Object.keys(metrics).length ? { metrics } : {}),
      found_via: union(existing.found_via, [c.found_via]),
    });
    this.replace(Source.parse(merged));
    return { id: existing.id, created: false };
  }

  private replace(s: Source) {
    this.sources = this.sources.map((x) => (x.id === s.id ? s : x));
    this.indexSource(s);
  }

  // A person or the vetter agent sets the tier; later merges keep it.
  setTier(id: string, decision: TierDecision) {
    const s = this.require(id);
    this.replace(Source.parse({ ...s, tier: decision }));
  }

  exclude(id: string, reason: string) {
    this.replace(Source.parse({ ...this.require(id), excluded_reason: reason }));
  }

  include(id: string) {
    const { excluded_reason: _, ...s } = this.require(id);
    this.replace(Source.parse(s));
  }

  // Adds database signals (e.g. PubMed types looked up later) and recomputes the tier.
  addSignals(id: string, signals: TierSignals) {
    const s = this.require(id);
    this.replace(Source.parse(this.retier({ ...s, signals: mergeSignals(s.signals, signals) })));
  }

  private require(id: string): Source {
    const s = this.get(id);
    if (!s) throw new Error(`no source ${id} in ${this.dir}`);
    return s;
  }

  save() {
    mkdirSync(this.dir, { recursive: true });
    const file = this.file;
    writeFileSync(`${file}.tmp`, `${JSON.stringify(this.sources, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  }

  saveText(text: SourceText) {
    this.require(text.source_id);
    mkdirSync(this.textDir, { recursive: true });
    writeFileSync(join(this.textDir, `${text.source_id}.json`), `${JSON.stringify(SourceText.parse(text), null, 2)}\n`);
  }

  text(id: string): SourceText | undefined {
    const f = join(this.textDir, `${id}.json`);
    return existsSync(f) ? SourceText.parse(JSON.parse(readFileSync(f, "utf8"))) : undefined;
  }
}
