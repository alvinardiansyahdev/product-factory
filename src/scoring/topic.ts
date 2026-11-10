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

export const AGENT_DIMENSIONS = ["pain_intensity", "buying_intent", "market_demand", "competition_gap", "specificity"] as const;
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
  market_demand: 15,
  competition_gap: 15,
  specificity: 10,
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
export type Shortlist = { topics: ScoredTopic[]; shortlist: string[]; recommended: string | null; short_of_minimum: boolean };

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
    const cited = [...new Set([...topic.source_ids, ...AGENT_DIMENSIONS.flatMap((d) => agent.dimensions[d].source_ids)])].map((id) => byId.get(id)).filter(usable);
    const dimensions: ScoredTopic["dimensions"] = {
      ...agent.dimensions,
      research_backing: researchBacking(topic.source_ids.map((id) => byId.get(id)).filter(usable)),
      evidence_quality: evidenceQuality(cited),
    };
    const sum = Object.values(weights).reduce((a, b) => a + b, 0);
    const total = Math.round((Object.entries(weights).reduce((acc, [d, w]) => acc + w * dimensions[d as Dimension]!.score, 0) / sum) * 100) / 100;
    const strong = total >= SCALES.build_total;
    const verdict: Verdict = !strong ? "skip" : dimensions.evidence_quality!.score >= SCALES.build_evidence_quality ? "build" : "needs_more_evidence";
    return { topic, skipped_by_filter: null, dimensions, total, verdict };
  });
  if (problems.length) throw new Error(`topic scoring refused:\n- ${problems.join("\n- ")}`);

  const rank = (a: ScoredTopic, b: ScoredTopic) =>
    b.total! - a.total! || b.dimensions.evidence_quality!.score - a.dimensions.evidence_quality!.score || a.topic.id.localeCompare(b.topic.id);
  const build = topics.filter((t) => t.verdict === "build").sort(rank);
  const more = topics.filter((t) => t.verdict === "needs_more_evidence").sort(rank);
  const shortlist = [...build, ...more].slice(0, SCALES.shortlist_max).map((t) => t.topic.id);
  return { topics, shortlist, recommended: build[0]?.topic.id ?? null, short_of_minimum: shortlist.length < SCALES.shortlist_min };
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
};
