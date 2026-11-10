import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ScriptFn } from "../core/registry.ts";
import { findQuote } from "../forge/skillpack.ts";
import { CandidateTopicList, CommunitySignals, CompetitorMap, MarketplaceSignals, PainPointList, WebSignals } from "../schemas/flow-a.ts";
import { hardFilter, type CandidateTopic } from "../scoring/topic.ts";
import { loadSourceKeys, sourceHttp, type SourceKeys } from "../sources/config.ts";
import { gatherYoutube, searchScholarly } from "../sources/gather.ts";
import type { Http } from "../sources/http.ts";
import type { Source, SourceKind } from "../sources/model.ts";
import { SourceRegistry } from "../sources/store.ts";
import { fetchWebPage, webCandidate } from "../sources/web.ts";

// Flow A scripts. Agents find, judge, and cluster; these fetch every page an agent cites, keep
// only quotes found word for word, assign ids, and run the research probe. One registry per
// run, in workspace/research-runs/<stamp>/, so every score cites a Source that exists.

export type ResearchEnv = { workspace: string; http?: () => Http; keys?: () => SourceKeys; now?: () => Date };

export const PROBE = { per_topic: 5, dbs: ["openalex", "pubmed"] } as const;
const YOUTUBE = { videos: 3, comments: 40 } as const;

export type Cited = { source_id: string; locator: string; quote: string };
export type Dropped = { what: string; reason: string };

const registryAt = (work: string) => new SourceRegistry(work, { file: "sources.json", textDir: join(work, "text") });
const err = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200);

// Fetches each URL once per script call and registers it; a failed fetch is remembered too.
function pages(reg: SourceRegistry, http: () => Http) {
  const seen = new Map<string, Promise<string>>();
  return (url: string, kind: SourceKind, via: string): Promise<string> => {
    let p = seen.get(url);
    if (!p) {
      p = (async () => {
        const page = await fetchWebPage(http(), url);
        if (!page.segments.length) throw new Error(`no text found at ${url}`);
        const { id } = reg.add(webCandidate(page, via, kind));
        reg.saveText({ source_id: id, origin: url, segments: page.segments });
        return id;
      })();
      seen.set(url, p);
    }
    return p;
  };
}

function cite(reg: SourceRegistry, source_id: string, quote: string): Cited | string {
  const s = reg.get(source_id);
  if (!s) return `${source_id} is not a Source`;
  if (s.excluded_reason) return `${source_id} was excluded`;
  const t = reg.text(source_id);
  if (!t) return `${source_id} has no stored text`;
  const hit = findQuote(t.segments, quote);
  return hit ? { source_id, locator: hit.locator, quote: hit.quote } : `quote not found verbatim in ${source_id}`;
}

const cut = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n)}…` : s);

export type SourceBrief = { id: string; title: string; kind: string; tier: string; url: string | null; year: number | null };
export const brief = (s: Source): SourceBrief => ({ id: s.id, title: s.title, kind: s.kind, tier: s.tier.tier, url: s.ids.url ?? (s.ids.doi ? `https://doi.org/${s.ids.doi}` : null), year: s.year ?? null });
const included = (reg: SourceRegistry) => reg.list().filter((s) => !s.excluded_reason);

export function researchScripts(env: ResearchEnv): Record<string, ScriptFn> {
  const keys = env.keys ?? (() => loadSourceKeys());
  const http = env.http ?? (() => sourceHttp(keys(), join(env.workspace, "cache", "http")));
  const now = env.now ?? (() => new Date());

  return {
    // After market-scout: opens every page it cites, keeps verbatim signals, and collects the
    // community texts (YouTube comments, forum threads) for community-analyst.
    flowAGatherWeb: async (inputs) => {
      const found = WebSignals.parse(inputs["web-signals.json"]);
      const work = join(env.workspace, "research-runs", now().toISOString().replace(/[:.]/g, "-"));
      mkdirSync(work, { recursive: true });
      writeFileSync(join(work, "run-input.json"), `${JSON.stringify(inputs["run-input.json"] ?? null, null, 2)}\n`);
      const reg = registryAt(work);
      const page = pages(reg, http);
      const audiences = new Set(found.audiences.map((a) => a.id));
      const dropped: Dropped[] = [];
      const errors: string[] = [];
      const known = (a: string, what: string) => audiences.has(a) || (dropped.push({ what, reason: `unknown audience ${a}` }), false);

      const signals: (Cited & { audience_id: string; kind: string })[] = [];
      for (const s of found.signals) {
        const what = `signal ${s.url} "${cut(s.quote)}"`;
        if (!known(s.audience_id, what)) continue;
        try {
          const c = cite(reg, await page(s.url, "web_page", `market-scout: ${s.found_via}`), s.quote);
          if (typeof c === "string") dropped.push({ what, reason: c });
          else signals.push({ audience_id: s.audience_id, kind: s.kind, ...c });
        } catch (e) {
          dropped.push({ what, reason: err(e) });
        }
      }

      const community = new Map<string, Set<string>>();
      const addCommunity = (id: string, audience: string) => community.set(id, (community.get(id) ?? new Set()).add(audience));
      const k = keys();
      for (const q of found.community.youtube_queries) {
        if (!known(q.audience_id, `youtube "${q.query}"`)) continue;
        if (!k.youtubeKey) {
          errors.push(`youtube "${q.query}": no YOUTUBE_API_KEY`);
          continue;
        }
        try {
          const r = await gatherYoutube(http(), reg, q.query, { key: k.youtubeKey, limit: YOUTUBE.videos, comments: YOUTUBE.comments });
          errors.push(...r.errors.map((e) => `${e.db}: ${err(e.error)}`));
          for (const id of r.ids) if (reg.get(id)?.kind === "community_post") addCommunity(id, q.audience_id);
        } catch (e) {
          errors.push(`youtube "${q.query}": ${err(e)}`);
        }
      }
      for (const t of found.community.threads) {
        if (!known(t.audience_id, `thread ${t.url}`)) continue;
        try {
          addCommunity(await page(t.url, "community_post", `market-scout: ${t.found_via}`), t.audience_id);
        } catch (e) {
          dropped.push({ what: `thread ${t.url}`, reason: err(e) });
        }
      }
      reg.save();

      const dump = {
        audiences: found.audiences,
        sources: [...community].flatMap(([id, aud]) => {
          const s = reg.get(id)!;
          const t = reg.text(id);
          return t ? [{ source_id: id, audience_ids: [...aud], title: s.title, url: s.ids.url ?? null, segments: t.segments }] : [];
        }),
      };
      writeFileSync(join(work, "gather-web.json"), `${JSON.stringify({ dropped, errors }, null, 2)}\n`);
      return { work_dir: work, audiences: found.audiences, signals, community: dump, dropped, errors, gaps: found.gaps };
    },

    // After marketplace-analyst: a product counts only if its page opens; complaints only if
    // they are on that page word for word.
    flowAMarketplace: async (inputs) => {
      const work = String(inputs["work.json"]);
      const found = MarketplaceSignals.parse(inputs["marketplace-signals.json"]);
      const reg = registryAt(work);
      const page = pages(reg, http);
      const dropped: Dropped[] = [];
      const products = [];
      for (const p of found.products) {
        let source_id: string;
        try {
          source_id = await page(p.url, "web_page", `marketplace-analyst: ${p.platform}`);
        } catch (e) {
          dropped.push({ what: `product ${p.url}`, reason: err(e) });
          continue;
        }
        const complaints: Cited[] = [];
        for (const c of p.complaints) {
          const r = cite(reg, source_id, c.quote);
          if (typeof r === "string") dropped.push({ what: `complaint "${cut(c.quote)}"`, reason: r });
          else complaints.push(r);
        }
        products.push({ ...p, source_id, complaints });
      }
      reg.save();
      return { products, dropped, gaps: found.gaps };
    },

    // After community-analyst: keeps verbatim quotes, then hands pain-analyst every signal
    // with its Sources.
    flowASignals: (inputs) => {
      const work = String(inputs["work.json"]);
      const web = inputs["web.json"] as { audiences: unknown[]; signals: (Cited & { audience_id: string; kind: string })[] };
      const market = inputs["marketplace.json"] as { products: { audience_id: string; title: string; price: string | null; positioning: string; source_id: string; complaints: Cited[] }[] };
      const themes = CommunitySignals.parse(inputs["community-signals.json"]);
      const reg = registryAt(work);
      const dropped: Dropped[] = [];
      const community = themes.themes.flatMap((t) => {
        const quotes = t.quotes.flatMap((q) => {
          const r = cite(reg, q.source_id, q.quote);
          if (typeof r === "string") return dropped.push({ what: `"${cut(q.quote)}"`, reason: r }), [];
          return [r];
        });
        if (!quotes.length) return dropped.push({ what: `theme "${cut(t.theme)}"`, reason: "no quote survived" }), [];
        return [{ origin: "community" as const, audience_id: t.audience_id, kind: t.kind, text: t.theme, evidence: quotes }];
      });
      const signals = [
        ...web.signals.map(({ audience_id, kind, ...c }) => ({ origin: "web" as const, audience_id, kind, text: c.quote, evidence: [c] })),
        ...market.products.map((p) => ({
          origin: "marketplace" as const,
          audience_id: p.audience_id,
          kind: "spend",
          text: `Sold: "${p.title}"${p.price ? ` at ${p.price}` : ""}. ${p.positioning}`,
          evidence: p.complaints,
          source_id: p.source_id,
        })),
        ...community,
      ];
      return {
        signals: { audiences: web.audiences, signals: signals.map((s, i) => ({ id: `SG${String(i + 1).padStart(3, "0")}`, ...s })) },
        sources: included(reg).map(brief),
        dropped,
      };
    },

    // After pain-analyst: keeps evidence found word for word, assigns ids, counts frequency.
    flowAPainPoints: (inputs) => {
      const work = String(inputs["work.json"]);
      const out = PainPointList.parse(inputs["pain-point-list.json"]);
      const reg = registryAt(work);
      const dropped: Dropped[] = [];
      const pain_points = out.pain_points.flatMap((p) => {
        const evidence = p.evidence.flatMap((e) => {
          const r = cite(reg, e.source_id, e.quote);
          if (typeof r === "string") return dropped.push({ what: `"${cut(e.quote)}"`, reason: r }), [];
          return [r];
        });
        if (!evidence.length) return dropped.push({ what: `Pain Point "${cut(p.statement)}"`, reason: "no evidence survived" }), [];
        return [{ ...p, evidence, frequency: new Set(evidence.map((e) => e.source_id)).size }];
      });
      return { pain_points: pain_points.map((p, i) => ({ id: `PP${String(i + 1).padStart(3, "0")}`, ...p })), dropped };
    },

    // After opportunity-generator: ids, Sources from the linked Pain Points, the hard filter,
    // and a scholarly probe per Topic that passes it.
    flowACandidates: async (inputs) => {
      const work = String(inputs["work.json"]);
      const out = CandidateTopicList.parse(inputs["candidate-topic-list.json"]);
      const pains = new Map((inputs["pain-points.json"] as { pain_points: { id: string; evidence: Cited[] }[] }).pain_points.map((p) => [p.id, p]));
      const reg = registryAt(work);
      const dropped: Dropped[] = [];
      const topics: CandidateTopic[] = [];
      for (const t of out.topics) {
        const unknown = t.pain_point_ids.filter((id) => !pains.has(id));
        const linked = t.pain_point_ids.filter((id) => pains.has(id));
        if (unknown.length) dropped.push({ what: `"${t.title}" links ${unknown.join(", ")}`, reason: "unknown Pain Point" });
        if (!linked.length) {
          dropped.push({ what: `Topic "${t.title}"`, reason: "no known Pain Point" });
          continue;
        }
        const { research_query: _q, ...rest } = t;
        topics.push({
          ...rest,
          id: `CT${String(topics.length + 1).padStart(2, "0")}`,
          pain_point_ids: linked,
          source_ids: [...new Set(linked.flatMap((id) => pains.get(id)!.evidence.map((e) => e.source_id)))],
        });
      }
      const queries = new Map(out.topics.map((t) => [t.title, t.research_query]));
      const k = keys();
      const opts = { contactEmail: k.contactEmail, ...(k.ncbiKey ? { ncbiKey: k.ncbiKey } : {}), limit: PROBE.per_topic, dbs: PROBE.dbs };
      const errors: string[] = [];
      const open = [];
      const filtered = [];
      for (const t of topics) {
        const reason = hardFilter(t);
        if (reason) {
          filtered.push({ id: t.id, title: t.title, reason });
          continue;
        }
        const query = queries.get(t.title)!;
        let ids: string[] = [];
        try {
          const r = await searchScholarly(http(), reg, query, opts);
          errors.push(...r.errors.map((e) => `${t.id} ${e.db}: ${err(e.error)}`));
          ids = r.ids;
        } catch (e) {
          errors.push(`${t.id} "${query}": ${err(e)}`);
        }
        const probe = ids.flatMap((id) => {
          const s = reg.get(id)!;
          return s.excluded_reason ? [] : [{ ...brief(s), abstract: s.abstract ? cut(s.abstract, 700) : null }];
        });
        open.push({ ...t, research_query: query, probe });
      }
      reg.save();
      return { candidates: { topics }, open, filtered, count: topics.length, dropped, errors };
    },

    // After competitor-analyst: a product counts only if its page opens.
    flowACompetitors: async (inputs) => {
      const work = String(inputs["work.json"]);
      const map = CompetitorMap.parse(inputs["competitor-map.json"]);
      const ids = new Set((inputs["candidates.json"] as { topics: { id: string }[] }).topics.map((t) => t.id));
      const reg = registryAt(work);
      const page = pages(reg, http);
      const dropped: Dropped[] = [];
      const topics = [];
      for (const t of map.topics) {
        if (!ids.has(t.topic_id)) {
          dropped.push({ what: t.topic_id, reason: "unknown Topic" });
          continue;
        }
        const products = [];
        for (const p of t.products) {
          try {
            products.push({ ...p, source_id: await page(p.url, "web_page", `competitor-analyst: ${t.topic_id}`) });
          } catch (e) {
            dropped.push({ what: `${t.topic_id} product ${p.url}`, reason: err(e) });
          }
        }
        topics.push({ ...t, products });
      }
      reg.save();
      return { competitors: { topics }, sources: [...reg.list()], dropped };
    },
  };
}
