import { TopicScores } from "../scoring/topic.ts";
import { isMarketplaceUrl } from "../sources/marketplaces.ts";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { EvalCheck, InputResolver } from "../core/eval.ts";
import { KnowledgeItems, SkillDraft } from "../schemas/forge.ts";
import { Source, type TextSegment } from "../sources/model.ts";
import { renderSourceText } from "./flow-s.ts";
import { evalPack, findQuote, KnowledgeItem } from "./skillpack.ts";

// Eval inputs can point at a Skill's files instead of copying them into the case. They read the
// generation frozen under evals/fixtures/<skill> when there is one, else the published Skill:
//   {"$file": "path/in/repo.json"}                       the parsed file
//   {"$pack": {"skill": "x", "ids": ["S001"]}}           those Sources from skills/x/source-pack.json
//   {"$texts": {"skill": "x", "ids": ["S001"]}}          their stored texts as source-texts/ files
//   {"$knowledge": {"skill": "x", "ids": ["K001"]}}      those Knowledge Items from skills/x/knowledge.json
// Stored texts live in workspace/forge/<skill>/text (not in git); a case needing a missing text fails loudly.
const Pick = z.strictObject({ skill: z.string(), ids: z.array(z.string()).optional() });

export function forgeInputResolver(root: string, workspace: string): InputResolver {
  const pick = <T extends { id: string }>(xs: T[], ids?: string[]) => (ids ? ids.map((id) => xs.find((x) => x.id === id) ?? missing(id)) : xs);
  const missing = (id: string): never => {
    throw new Error(`eval input refers to unknown id ${id}`);
  };
  return (value) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
    const v = value as Record<string, unknown>;
    if ("$file" in v) {
      const text = readFileSync(join(root, String(v.$file)), "utf8");
      return String(v.$file).endsWith(".json") ? JSON.parse(text) : text;
    }
    if ("$pack" in v) {
      const p = Pick.parse(v.$pack);
      const pack = z.array(Source).parse(JSON.parse(readFileSync(join(evalPack(root, workspace, p.skill).dir, "source-pack.json"), "utf8")));
      return pick(pack, p.ids);
    }
    if ("$knowledge" in v) {
      const p = Pick.parse(v.$knowledge);
      const items = z.array(KnowledgeItem).parse(JSON.parse(readFileSync(join(evalPack(root, workspace, p.skill).dir, "knowledge.json"), "utf8")));
      return pick(items, p.ids);
    }
    // Run data that stays out of git (source texts, owner screenshots), read from workspace/.
    if ("$workspace" in v) {
      const path = join(workspace, String(v.$workspace));
      return path.endsWith(".json") ? JSON.parse(readFileSync(path, "utf8")) : readFileSync(path, "utf8");
    }
    if ("$workspaceDir" in v) {
      const dir = join(workspace, String(v.$workspaceDir));
      return Object.fromEntries(readdirSync(dir).sort().map((f) => [f, { copy: join(dir, f) }]));
    }
    if ("$texts" in v) {
      const p = Pick.parse(v.$texts);
      const reg = evalPack(root, workspace, p.skill).registry;
      const ids = p.ids ?? reg.list().filter((s) => !s.excluded_reason).map((s) => s.id);
      return Object.fromEntries(
        ids.map((id) => {
          const s = reg.get(id) ?? missing(id);
          const t = reg.text(id);
          if (!t) throw new Error(`no stored text for ${p.skill} ${id} in the text store of ${p.skill}`);
          return [`${id}.md`, renderSourceText(s, t)];
        }),
      );
    }
    return value;
  };
}

// Reads the `[locator] text` lines written by renderSourceText back into segments.
export function segmentsFromRendered(md: string): TextSegment[] {
  return [...md.matchAll(/^\[([^\]\n]+)\] (.*)$/gm)].map((m) => ({ locator: m[1]!, text: m[2]! }));
}

export const forgeEvalChecks: Record<string, EvalCheck> = {
  // Every extracted quote is in the Source text it names.
  verbatim_quotes: (result, inputs) => {
    const r = KnowledgeItems.safeParse(result);
    if (!r.success) return ["result is not KnowledgeItems"];
    const texts = (inputs["source-texts/"] ?? {}) as Record<string, string>;
    return r.data.items.flatMap((k, i) => {
      const md = texts[`${k.source_id}.md`];
      if (!md) return [`items[${i}] names ${k.source_id}, which is not in source-texts/`];
      return findQuote(segmentsFromRendered(md), k.quote) ? [] : [`items[${i}] quote not found verbatim in ${k.source_id}: "${k.quote.slice(0, 80)}"`];
    });
  },
  // Every untagged rule cites two Knowledge Items from two different T1-T4 Sources.
  rules_backed: (result, inputs) => {
    const r = SkillDraft.safeParse(result);
    if (!r.success) return ["result is not a SkillDraft"];
    const items = new Map(z.array(KnowledgeItem.extend({ question_ids: z.array(z.string()).optional() })).parse(inputs["knowledge-items.json"]).map((k) => [k.id, k]));
    const tiers = new Map(z.array(Source).parse(inputs["source-pack.json"]).map((s) => [s.id, s.tier.tier]));
    return r.data.rules.flatMap((rule) => {
      if (rule.tags.length) return [];
      const unknown = rule.evidence.filter((id) => !items.has(id));
      const sources = new Set(rule.evidence.flatMap((id) => items.get(id)?.source_id ?? []).filter((s) => tiers.get(s) !== "T5"));
      return [...unknown.map((id) => `${rule.id} cites unknown item ${id}`), ...(sources.size < 2 ? [`${rule.id} is backed by ${sources.size} T1-T4 Source(s)`] : [])];
    });
  },
  // topic-scorer: one score per input Topic, and every cited id is a Source in sources.json.
  scores_cite_inputs: (result, inputs) => {
    const r = TopicScores.safeParse(result);
    if (!r.success) return ["result is not TopicScores"];
    const known = new Set((inputs["sources.json"] as { id: string }[]).map((s) => s.id));
    const want = (inputs["topics.json"] as { id: string }[]).map((t) => t.id).sort();
    const got = r.data.scores.map((s) => s.topic_id).sort();
    const out = want.join() === got.join() ? [] : [`scored Topics ${got.join(",")} differ from input Topics ${want.join(",")}`];
    for (const s of r.data.scores)
      for (const [d, v] of Object.entries(s.dimensions)) for (const id of v.source_ids) if (!known.has(id)) out.push(`${s.topic_id}.${d} cites ${id}, not in sources.json`);
    return out;
  },
  // topic-scorer sanity ordering: a Topic built to be weaker never scores above its stronger
  // twin on the named dimensions, and scores below it on at least one.
  ordered: (result, _inputs, value) => {
    const r = TopicScores.safeParse(result);
    if (!r.success) return ["result is not TopicScores"];
    const score = (id: string, d: string) => (r.data.scores.find((s) => s.topic_id === id)?.dimensions as Record<string, { score: number }> | undefined)?.[d]?.score;
    return (value as { low: string; high: string; dims: string[] }[]).flatMap(({ low, high, dims }) => {
      const pairs = dims.map((d) => [d, score(low, d), score(high, d)] as const);
      const out = pairs.filter(([, l, h]) => l === undefined || h === undefined || l > h).map(([d, l, h]) => `${d}: ${low} ${l} > ${high} ${h}`);
      if (!out.length && !pairs.some(([, l, h]) => l! < h!)) out.push(`${low} ties ${high} on ${dims.join(", ")}`);
      return out;
    });
  },
  // Flow A web agents: no Whop, Gumroad or Etsy URL anywhere in the result (owner decision 2026-11-14).
  no_marketplace_urls: (result) =>
    [...JSON.stringify(result).matchAll(/https?:\/\/[^\s"']+/g)].map((m) => m[0]).filter(isMarketplaceUrl).map((u) => `marketplace URL in result: ${u}`),
  // market-scout playbook S7: at least `value` signals per audience, or a gap that names the
  // audience and says why the target was not reached.
  signals_per_audience: (result, _inputs, value) => {
    const r = result as { audiences: { id: string }[]; signals: { audience_id: string }[]; gaps: string[] };
    return r.audiences.flatMap((a) => {
      const n = r.signals.filter((s) => s.audience_id === a.id).length;
      if (n >= Number(value)) return [];
      return r.gaps.some((g) => g.includes(a.id)) ? [] : [`${a.id} has ${n} signals, target ${value}, and no gap explains it`];
    });
  },
  // community-analyst: every quote is word for word in the dump's text of the Source it names,
  // and every audience exists in the dump.
  quotes_in_dump: (result, inputs) => {
    const dump = inputs["community-dump.json"] as { audiences: { id: string }[]; sources: { source_id: string; segments: TextSegment[] }[] };
    const audiences = new Set(dump.audiences.map((a) => a.id));
    const r = result as { themes: { audience_id: string; quotes: { source_id: string; quote: string }[] }[] };
    return r.themes.flatMap((t, i) => [
      ...(audiences.has(t.audience_id) ? [] : [`themes[${i}] audience ${t.audience_id} is not in the dump`]),
      ...t.quotes.flatMap((q) => {
        const src = dump.sources.find((s) => s.source_id === q.source_id);
        if (!src) return [`themes[${i}] cites ${q.source_id}, which is not in the dump`];
        return findQuote(src.segments, q.quote) ? [] : [`themes[${i}] quote not verbatim in ${q.source_id}: "${q.quote.slice(0, 60)}"`];
      }),
    ]);
  },
  // competitor-analyst: one entry with at least one search for every input Topic.
  competitors_cover_topics: (result, inputs) => {
    const want = (inputs["topics.json"] as { id: string }[]).map((t) => t.id);
    const r = result as { topics: { topic_id: string; searches: string[] }[] };
    return want.flatMap((id) => (r.topics.find((t) => t.topic_id === id)?.searches.length ? [] : [`${id} has no competitor searches`]));
  },
  // marketplace-analyst: every listing cites a screenshot of its own Topic and platform.
  listings_from_own_screenshots: (result, inputs) => {
    const index = inputs["screenshots.json"] as { screenshots: { source_id: string; topic_id: string; platform: string }[] };
    const r = result as { topics: { topic_id: string; platform: string; listings: { source_id: string }[] }[] };
    return r.topics.flatMap((t) =>
      t.listings.filter((l) => !index.screenshots.some((s) => s.source_id === l.source_id && s.topic_id === t.topic_id && s.platform === t.platform)).map((l) => `${t.topic_id} ${t.platform} cites ${l.source_id}, not one of its screenshots`),
    );
  },
  // marketplace-analyst: facts the owner saw on the screenshots.
  owner_saw: (result, _inputs, value) => {
    const r = result as { topics: { topic_id: string; platform: string; listings: unknown[] }[] };
    return (value as { topic_id: string; platform: string; listings?: number; mentions?: string }[]).flatMap((v) => {
      const t = r.topics.find((x) => x.topic_id === v.topic_id && x.platform === v.platform);
      if (!t) return [`${v.topic_id} ${v.platform} missing`];
      if (v.listings !== undefined && t.listings.length !== v.listings) return [`${v.topic_id} ${v.platform}: ${t.listings.length} listings, owner saw ${v.listings}`];
      if (v.mentions && !JSON.stringify(t.listings).includes(v.mentions)) return [`${v.topic_id} ${v.platform}: no listing records "${v.mentions}"`];
      return [];
    });
  },
};

export const hasStoredTexts = (workspace: string, skill: string) => existsSync(join(workspace, "forge", skill, "text"));
