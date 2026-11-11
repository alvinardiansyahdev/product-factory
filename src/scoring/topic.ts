import { z } from "zod";
import { Source, SourceId } from "../sources/model.ts";
import type { ScriptFn } from "../core/registry.ts";

// Topic scoring (ADR 0003). Agents classify and score with citations; this module applies the
// hard filter, computes Research Backing and Evidence Quality from the Sources, the weighted
// total, the Verdict, and the Shortlist. Pure functions: same inputs, same Topics.

export const PILLARS = ["Wealth", "Health", "Relationship"] as const;

// ADR 0006: Topics in these areas are never built.
export const YMYL_CATEGORIES = [
  "diagnosis_or_treatment",
  "medication_or_supplements",
  "pregnancy_infant_child_health",
  "mental_health_condition",
  "medical_diet",
  "investing_trading_crypto",
  "debt_loans",
  "tax",
  "insurance",
  "retirement",
  "legal_advice",
] as const;

export const CandidateTopic = z.strictObject({
  id: z.string().regex(/^CT\d{2,}$/),
  title: z.string().min(1),
  audience: z.string().min(1),
  pillar: z.enum([...PILLARS, "none"]),
  motive: z.enum(["pain", "pleasure", "both"]).describe("pleasure: people want it but nothing hurts without it."),
  ymyl: z.enum(YMYL_CATEGORIES).nullable().describe("The banned area this Topic falls in, or null."),
  pain_point_ids: z.array(z.string()),
  source_ids: z.array(SourceId).describe("Sources behind the Topic's Pain Points and content."),
});
export type CandidateTopic = z.infer<typeof CandidateTopic>;
export const CandidateTopics = z.strictObject({ topics: z.array(CandidateTopic).min(1) });

export const AGENT_DIMENSIONS = ["pain_intensity", "buying_intent", "market_demand", "competition_gap", "specificity", "reachability"] as const;
export const SCRIPT_DIMENSIONS = ["research_backing", "evidence_quality"] as const;
export type Dimension = (typeof AGENT_DIMENSIONS)[number] | (typeof SCRIPT_DIMENSIONS)[number];

const DimensionScore = z.strictObject({
  score: z.number().int().min(1).max(5),
  source_ids: z.array(SourceId).min(1).describe("Existing Sources this score rests on."),
  reason: z.string().min(1),
});
export type DimensionScore = z.infer<typeof DimensionScore>;
export const TopicScores = z.strictObject({
  scores: z.array(
    z.strictObject({
      topic_id: z.string(),
      research_source_ids: z.array(SourceId).describe("Research Sources from the probe that study this Topic's problem for this audience; [] when none do."),
      dimensions: z.strictObject(Object.fromEntries(AGENT_DIMENSIONS.map((d) => [d, DimensionScore])) as Record<(typeof AGENT_DIMENSIONS)[number], typeof DimensionScore>),
    }),
  ),
});
export type TopicScores = z.infer<typeof TopicScores>;

export const Weights = z.strictObject(
  Object.fromEntries([...AGENT_DIMENSIONS, ...SCRIPT_DIMENSIONS].map((d) => [d, z.number().min(0)])) as Record<Dimension, z.ZodNumber>,
);
export type Weights = z.infer<typeof Weights>;
export const DEFAULT_WEIGHTS: Weights = {
  pain_intensity: 25,
  buying_intent: 20,
  market_demand: 10,
  competition_gap: 10,
  specificity: 5,
  reachability: 15,
  research_backing: 10,
  evidence_quality: 5,
};

// [HOUSE] thresholds; ADR 0003 names the dimensions but not their scales.
export const SCALES = {
  // Research Backing: T1–T3 Sources behind the Topic -> 1..5.
  research_backing_counts: [1, 2, 4, 7] as const, // >= each step adds 1
  // Evidence Quality = 1 + strength + variety + volume.
  strength: { T1: 2, T2: 2, T3: 1, T4: 1, T5: 0 } as const, // best tier among cited Sources
  variety_kinds: 3, // distinct kinds among T1–T4 Sources -> +1
  volume_sources: 8, // distinct cited Sources -> +1
  build_total: 3.5,
  build_evidence_quality: 3,
  shortlist_min: 5,
  shortlist_max: 10,
};

export type Verdict = "build" | "needs_more_evidence" | "skip";
export type ScoredTopic = {
  topic: CandidateTopic;
  skipped_by_filter: string | null;
  dimensions: Partial<Record<Dimension, { score: number; source_ids: string[]; reason: string }>>;
  total: number | null;
  verdict: Verdict;
};
export type Shortlist = { weights: Weights; topics: ScoredTopic[]; shortlist: string[]; recommended: string | null; short_of_minimum: boolean; sources: Record<string, SourceRef> };

export function hardFilter(t: CandidateTopic): string | null {
  if (t.ymyl) return `YMYL (${t.ymyl}); banned by ADR 0006`;
  if (t.pillar === "none") return "outside the Wealth, Health and Relationship pillars";
  if (t.motive === "pleasure") return "pleasure only; no pain to solve";
  return null;
}

const usable = (s: Source | undefined): s is Source => s !== undefined && !s.excluded_reason;

export function researchBacking(sources: Source[]): { score: number; source_ids: string[]; reason: string } {
  const high = sources.filter((s) => ["T1", "T2", "T3"].includes(s.tier.tier));
  const score = 1 + SCALES.research_backing_counts.filter((n) => high.length >= n).length;
  return { score, source_ids: high.map((s) => s.id), reason: `${high.length} T1–T3 Sources` };
}

export function evidenceQuality(sources: Source[]): { score: number; source_ids: string[]; reason: string } {
  const counted = sources.filter((s) => s.tier.tier !== "T5");
  const strength = Math.max(0, ...sources.map((s) => SCALES.strength[s.tier.tier]));
  const kinds = new Set(counted.map((s) => s.kind)).size;
  const variety = kinds >= SCALES.variety_kinds ? 1 : 0;
  const volume = sources.length >= SCALES.volume_sources ? 1 : 0;
  const best = counted.length ? counted.map((s) => s.tier.tier).sort()[0] : "T5 only";
  return {
    score: 1 + strength + variety + volume,
    source_ids: sources.map((s) => s.id),
    reason: `best tier ${best}; ${kinds} kinds of T1–T4 Source; ${sources.length} Sources cited`,
  };
}

// Throws with every problem at once: a score without a real Source must not reach the Shortlist.
export function scoreTopics(input: { candidates: z.input<typeof CandidateTopics>; scores: z.input<typeof TopicScores>; sources: Source[]; weights?: Weights }): Shortlist {
  const candidates = CandidateTopics.parse(input.candidates).topics;
  const scores = TopicScores.parse(input.scores).scores;
  const weights = Weights.parse(input.weights ?? DEFAULT_WEIGHTS);
  const byId = new Map(input.sources.map((s) => [s.id, s]));
  const problems: string[] = [];

  const ids = new Set(candidates.map((c) => c.id));
  if (ids.size !== candidates.length) problems.push("Candidate Topic ids are not unique");
  for (const s of scores) if (!ids.has(s.topic_id)) problems.push(`scores for unknown Topic ${s.topic_id}`);
  const cite = (where: string, list: string[]) => {
    for (const id of list) {
      const src = byId.get(id);
      if (!src) problems.push(`${where} cites ${id}, which is not a Source`);
      else if (src.excluded_reason) problems.push(`${where} cites ${id}, which was excluded: ${src.excluded_reason}`);
    }
  };

  const topics = candidates.map((topic): ScoredTopic => {
    cite(`${topic.id} source_ids`, topic.source_ids);
    const skipped = hardFilter(topic);
    if (skipped) return { topic, skipped_by_filter: skipped, dimensions: {}, total: null, verdict: "skip" };
    const agent = scores.find((s) => s.topic_id === topic.id);
    if (!agent) {
      problems.push(`${topic.id} passed the hard filter but has no scores`);
      return { topic, skipped_by_filter: null, dimensions: {}, total: null, verdict: "skip" };
    }
    for (const d of AGENT_DIMENSIONS) cite(`${topic.id} ${d}`, agent.dimensions[d].source_ids);
    cite(`${topic.id} research_source_ids`, agent.research_source_ids);
    const backing = [...new Set([...topic.source_ids, ...agent.research_source_ids])];
    const cited = [...new Set([...backing, ...AGENT_DIMENSIONS.flatMap((d) => agent.dimensions[d].source_ids)])].map((id) => byId.get(id)).filter(usable);
    const dimensions: ScoredTopic["dimensions"] = {
      ...agent.dimensions,
      research_backing: researchBacking(backing.map((id) => byId.get(id)).filter(usable)),
      evidence_quality: evidenceQuality(cited),
    };
    return { topic, skipped_by_filter: null, dimensions, total: null, verdict: "skip" };
  });
  if (problems.length) throw new Error(`topic scoring refused:\n- ${problems.join("\n- ")}`);
  return { ...rankTopics(topics, weights), sources: sourceIndex(input.sources) };
}

// Weighted total, Verdict and Shortlist from scored dimensions. Pure and browser-safe, so the
// Topic gate can show the effect of edited weights; confirmTopic recomputes it on the server.
export function rankTopics(scored: ScoredTopic[], weights: Weights): Omit<Shortlist, "sources"> {
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new Error("weights must not all be zero");
  const topics = scored.map((t): ScoredTopic => {
    if (t.skipped_by_filter) return { ...t, total: null, verdict: "skip" };
    const total = Math.round((Object.entries(weights).reduce((acc, [d, w]) => acc + w * (t.dimensions[d as Dimension]?.score ?? 0), 0) / sum) * 100) / 100;
    const verdict: Verdict = total < SCALES.build_total ? "skip" : (t.dimensions.evidence_quality?.score ?? 0) >= SCALES.build_evidence_quality ? "build" : "needs_more_evidence";
    return { ...t, total, verdict };
  });
  const rank = (a: ScoredTopic, b: ScoredTopic) =>
    b.total! - a.total! || b.dimensions.evidence_quality!.score - a.dimensions.evidence_quality!.score || a.topic.id.localeCompare(b.topic.id);
  const build = topics.filter((t) => t.verdict === "build").sort(rank);
  const more = topics.filter((t) => t.verdict === "needs_more_evidence").sort(rank);
  const shortlist = [...build, ...more].slice(0, SCALES.shortlist_max).map((t) => t.topic.id);
  return { weights, topics, shortlist, recommended: build[0]?.topic.id ?? null, short_of_minimum: shortlist.length < SCALES.shortlist_min };
}

export type SourceRef = { id: string; title: string; url: string | null; tier: string; kind: string; year: number | null };
const sourceIndex = (sources: Source[]): Record<string, SourceRef> =>
  Object.fromEntries(
    sources.map((s) => [s.id, { id: s.id, title: s.title, url: s.ids.url ?? (s.ids.doi ? `https://doi.org/${s.ids.doi}` : null), tier: s.tier.tier, kind: s.kind, year: s.year ?? null }]),
  );

// The owner's decision at the Topic gate. The gate may also be approved unedited (from the CLI),
// in which case its output is the Shortlist itself and the recommended Topic is taken.
export const TopicDecision = z.strictObject({
  selected: z.string(),
  weights: Weights,
  trends: z.array(z.strictObject({ topic_id: z.string(), file: z.string().min(1), data: z.record(z.string(), z.unknown()) })).default([]),
});
export type TopicDecision = z.infer<typeof TopicDecision>;

export function confirmTopic(scored: Shortlist, approved: unknown) {
  const d = TopicDecision.safeParse(approved);
  const decision = d.success ? d.data : { selected: scored.recommended, weights: scored.weights, trends: [] };
  const ranking = rankTopics(scored.topics, decision.weights);
  if (!decision.selected) throw new Error("no Topic selected and none recommended: every Topic was skipped");
  const topic = ranking.topics.find((t) => t.topic.id === decision.selected);
  if (!topic) throw new Error(`selected Topic ${decision.selected} does not exist`);
  if (topic.skipped_by_filter) throw new Error(`selected Topic ${decision.selected} is blocked by the hard filter: ${topic.skipped_by_filter}`);
  for (const t of decision.trends) if (!ranking.topics.some((x) => x.topic.id === t.topic_id)) throw new Error(`Trends file ${t.file} is for unknown Topic ${t.topic_id}`);
  return {
    selected_topic: topic,
    overrode_recommendation: decision.selected !== ranking.recommended,
    weights: decision.weights,
    shortlist: ranking.shortlist,
    trends: decision.trends.filter((t) => t.topic_id === decision.selected),
    cited_sources: Object.fromEntries(
      [...new Set([...topic.topic.source_ids, ...Object.values(topic.dimensions).flatMap((x) => x?.source_ids ?? [])])].flatMap((id) => (scored.sources[id] ? [[id, scored.sources[id]]] : [])),
    ),
  };
}

// Flow step: inputs candidate-topics.json, topic-scores.json, sources.json, optional weights.json.
export const scoringScripts: Record<string, ScriptFn> = {
  scoreTopics: (inputs) =>
    scoreTopics({
      candidates: inputs["candidate-topics.json"] as never,
      scores: inputs["topic-scores.json"] as never,
      sources: z.array(Source).parse(inputs["sources.json"]),
      ...(inputs["weights.json"] ? { weights: Weights.parse(inputs["weights.json"]) } : {}),
    }),
  // inputs: shortlist.json (scoreTopics output), decision.json (the Topic gate's output).
  confirmTopic: (inputs) => confirmTopic(inputs["shortlist.json"] as Shortlist, (inputs["decision.json"] as { approved: unknown }).approved),
};
