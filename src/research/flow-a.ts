import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ScriptFn } from "../core/registry.ts";
import { findQuote } from "../forge/skillpack.ts";
import { CandidateTopicList, CommunitySignals, CompetitorMap, MarketplaceObservations, PainPointList, WebSignals } from "../schemas/flow-a.ts";
import { hardFilter, TopicScores, type CandidateTopic, type Shortlist } from "../scoring/topic.ts";
import { loadSourceKeys, sourceHttp, type SourceKeys } from "../sources/config.ts";
import { gatherYoutube, searchScholarly } from "../sources/gather.ts";
import type { Http } from "../sources/http.ts";
import type { Source, SourceKind } from "../sources/model.ts";
import { SourceRegistry } from "../sources/store.ts";
import { isMarketplaceUrl } from "../sources/marketplaces.ts";
import { fetchWebPage, webCandidate } from "../sources/web.ts";
import { fromVideo, searchVideoItems, youtubeChannels, type ChannelStats } from "../sources/youtube.ts";

// Flow A scripts. Agents find, judge, and cluster; these fetch every page an agent cites, keep
// only quotes found word for word, assign ids, and run the research probe. One registry per
// run, in workspace/research-runs/<stamp>/, so every score cites a Source that exists.

export type ResearchEnv = { workspace: string; http?: () => Http; keys?: () => SourceKeys; now?: () => Date };

export const PROBE = { per_topic: 5, dbs: ["openalex", "pubmed"] } as const;
const YOUTUBE = { videos: 3, comments: 40 } as const;
// Owner decision 2026-11-14: screenshots only for the top shortlisted Topics, Gumroad and Whop only.
export const MARKET = { topics: 5, platforms: ["gumroad", "whop"] as const, open: { gumroad: "https://gumroad.com/discover", whop: "https://whop.com/discover" } } as const;
const IMAGE = /\.(png|jpe?g|webp)$/i;
// Owner decision 2026-11-15: Reachability rests on creators who already reach the audience,
// measured with the YouTube Data API for the top 10 Topics (two searches each, ~2,000 units).
export const CHANNELS = { topics: 10, videos: 10 } as const;

// The shortlist first, then the highest totals, so a run where every Topic is skipped still
// sends its best Topics to the evidence steps.
const topIds = (ranked: Shortlist, n: number) =>
  [...new Set([...ranked.shortlist, ...ranked.topics.filter((t) => !t.skipped_by_filter && t.total !== null).sort((a, b) => b.total! - a.total!).map((t) => t.topic.id)])].slice(0, n);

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
        if (isMarketplaceUrl(url)) throw new Error(`not opened: ${new URL(url).hostname} forbids automated access; marketplace evidence comes from owner screenshots`);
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

    // After community-analyst: keeps verbatim quotes, then hands pain-analyst every signal
    // with its Sources.
    flowASignals: (inputs) => {
      const work = String(inputs["work.json"]);
      const web = inputs["web.json"] as { audiences: unknown[]; signals: (Cited & { audience_id: string; kind: string })[] };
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

    // After the first ranking: the owner's checklist for the marketplace gate, for the top
    // Topics by total that passed the hard filter. Not only the Shortlist: marketplace evidence
    // can raise Buying Intent and Competition Gap, so a Topic just under the build bar must be
    // checked too. One folder per Topic and platform; the search phrase is competitor-analyst's
    // first search.
    flowAMarketPlan: (inputs) => {
      const work = String(inputs["work.json"]);
      const ranked = inputs["shortlist.json"] as Shortlist;
      const open = inputs["open.json"] as { id: string }[];
      const comp = inputs["competitors.json"] as { topics: { topic_id: string; searches: string[] }[] };
      const ids = topIds(ranked, MARKET.topics);
      const checklist = ids.map((id) => {
        const t = ranked.topics.find((x) => x.topic.id === id)!.topic;
        const search = comp.topics.find((c) => c.topic_id === id)?.searches[0] ?? t.title;
        const platforms = MARKET.platforms.map((platform) => {
          const folder = join(work, "screenshots", id, platform);
          mkdirSync(folder, { recursive: true });
          return { platform, open: MARKET.open[platform], search, folder };
        });
        return { topic_id: id, title: t.title, audience: t.audience, platforms };
      });
      return {
        checklist,
        steps: [
          "For each Topic and platform: open the link, search the phrase, keep the default sort.",
          "Take a screenshot of the first screen of results, then scroll once and take another. Optional: open the top listing and screenshot its ratings and reviews.",
          "Save the screenshots in that Topic and platform's folder, then approve. A folder left empty is read as 'not checked', not as 'no products'.",
          "Do not log in to see more, and do not check Etsy.",
        ],
        open: open.filter((t) => ids.includes(t.id)),
      };
    },

    // Creators who already reach each top Topic's audience: YouTube videos on the problem and
    // the channels behind them. Every video becomes a Source the scorer can cite.
    flowAChannels: async (inputs) => {
      const work = String(inputs["work.json"]);
      const ranked = inputs["shortlist.json"] as Shortlist;
      const open = inputs["open.json"] as { id: string }[];
      const comp = inputs["competitors.json"] as { topics: { topic_id: string; searches: string[] }[] };
      const ids = topIds(ranked, CHANNELS.topics);
      const key = keys().youtubeKey ?? "";
      const gaps: string[] = [];
      const topics: unknown[] = [];
      if (!key) gaps.push("no YOUTUBE_API_KEY: channels not checked");
      const reg = registryAt(work);
      for (const id of key ? ids : []) {
        const t = ranked.topics.find((x) => x.topic.id === id)!.topic;
        const queries = [...new Set([t.title, comp.topics.find((c) => c.topic_id === id)?.searches[0]].filter((q): q is string => !!q))];
        const videos = new Map<string, { source_id: string; title: string; channel_id: string; views: number | null; year: number }>();
        for (const q of queries) {
          try {
            for (const v of await searchVideoItems(http(), q, { key, limit: CHANNELS.videos })) {
              if (videos.has(v.id) || !v.snippet.channelId) continue;
              const { id: source_id } = reg.add(fromVideo(v, `youtube:${q}`));
              videos.set(v.id, { source_id, title: v.snippet.title, channel_id: v.snippet.channelId, views: v.statistics?.viewCount ? Number(v.statistics.viewCount) : null, year: Number(v.snippet.publishedAt.slice(0, 4)) });
            }
          } catch (e) {
            gaps.push(`${id} youtube "${q}": ${err(e)}`);
          }
        }
        const vids = [...videos.values()];
        let stats: ChannelStats[] = [];
        try {
          stats = await youtubeChannels(http(), [...new Set(vids.map((v) => v.channel_id))], key);
        } catch (e) {
          gaps.push(`${id} channel stats: ${err(e)}`);
        }
        const channels = stats
          .map((c) => {
            const mine = vids.filter((v) => v.channel_id === c.id);
            return { channel_id: c.id, title: c.title, subscribers: c.subscribers, channel_videos: c.videos, topic_videos: mine.map((v) => ({ source_id: v.source_id, title: v.title, views: v.views, year: v.year })) };
          })
          .sort((a, b) => (b.subscribers ?? -1) - (a.subscribers ?? -1));
        topics.push({ topic_id: id, queries, videos_found: vids.length, channels });
      }
      reg.save();
      return {
        channels: { topics, gaps, note: "YouTube Data API counts on the run date. Subscribers null = hidden by the channel. A channel is reach only if its videos are about this Topic's problem." },
        open: open.filter((t) => ids.includes(t.id)),
        sources: [...reg.list()],
      };
    },

    // After the marketplace gate: every image the owner saved becomes a T5 screenshot Source.
    flowAScreenshots: (inputs) => {
      const work = String(inputs["work.json"]);
      const plan = inputs["plan.json"] as { checklist: { topic_id: string; title: string; audience: string; platforms: { platform: string; search: string; folder: string }[] }[] };
      const reg = registryAt(work);
      const images: Record<string, { copy: string }> = {};
      const screenshots: { source_id: string; file: string; topic_id: string; platform: string; taken: string }[] = [];
      const missing: string[] = [];
      for (const t of plan.checklist)
        for (const p of t.platforms) {
          const files = existsSync(p.folder) ? readdirSync(p.folder).filter((f) => IMAGE.test(f)).sort() : [];
          if (!files.length) missing.push(`${t.topic_id} ${p.platform}`);
          for (const f of files) {
            const path = join(p.folder, f);
            const taken = statSync(path).mtime;
            const { id } = reg.add({ kind: "screenshot", title: `${p.platform} search "${p.search}" for ${t.topic_id}: ${f}`, ids: {}, authors: ["owner"], year: taken.getUTCFullYear(), venue: p.platform, signals: {}, found_via: "owner screenshot at the Flow A marketplace gate" });
            const file = `${id}${f.slice(f.lastIndexOf(".")).toLowerCase()}`;
            images[file] = { copy: path };
            screenshots.push({ source_id: id, file, topic_id: t.topic_id, platform: p.platform, taken: taken.toISOString() });
          }
        }
      reg.save();
      const topics = plan.checklist.map(({ topic_id, title, audience, platforms }) => ({ topic_id, title, audience, search: platforms[0]?.search ?? title }));
      return { images, index: { topics, screenshots, missing }, count: screenshots.length };
    },

    // After marketplace-analyst: a listing counts only if it cites a screenshot of that Topic and
    // platform. Screenshot text cannot be checked word for word, so values stay labelled as read
    // by the agent from the owner's screenshot.
    flowACheckMarketplace: (inputs) => {
      const work = String(inputs["work.json"]);
      const index = inputs["index.json"] as { screenshots: { source_id: string; topic_id: string; platform: string }[]; missing: string[] };
      const found = MarketplaceObservations.parse(inputs["marketplace-observations.json"]);
      const reg = registryAt(work);
      const dropped: Dropped[] = [];
      const topics = found.topics.map((t) => ({
        ...t,
        listings: t.listings.filter((l) => {
          const s = index.screenshots.find((x) => x.source_id === l.source_id);
          if (s && s.topic_id === t.topic_id && s.platform === t.platform) return true;
          dropped.push({ what: `${t.topic_id} ${t.platform} "${cut(l.title)}"`, reason: s ? `${l.source_id} is a screenshot of ${s.topic_id} ${s.platform}` : `${l.source_id} is not a screenshot from the gate` });
          return false;
        }),
        read_by: "agent from owner screenshot" as const,
      }));
      return { marketplace: { topics, not_checked: index.missing }, dropped, gaps: found.gaps, sources: [...reg.list()] };
    },

    // The rescored shortlisted Topics replace their first scores; every other Topic keeps its own.
    flowAMergeScores: (inputs) => {
      const first = TopicScores.parse(inputs["first.json"]).scores;
      const again = TopicScores.parse(inputs["rescore.json"]).scores;
      // The rescore adds marketplace screenshots and YouTube channels; only these dimensions use them.
      const fromMarket = ["buying_intent", "market_demand", "competition_gap", "reachability"] as const;
      return {
        scores: first.map((s) => {
          const a = again.find((x) => x.topic_id === s.topic_id);
          if (!a) return s;
          return { ...s, dimensions: { ...s.dimensions, ...Object.fromEntries(fromMarket.map((k) => [k, a.dimensions[k]])) } };
        }),
      };
    },
  };
}
