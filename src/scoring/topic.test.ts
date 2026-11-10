import { describe, expect, it } from "vitest";
import type { Source, SourceKind, Tier } from "../sources/model.ts";
import { confirmTopic, DEFAULT_WEIGHTS, evidenceQuality, researchBacking, scoreTopics, scoringScripts, type CandidateTopic } from "./topic.ts";

const src = (n: number, tier: Tier, kind: SourceKind = "paper", excluded?: string): Source => ({
  id: `S${String(n).padStart(3, "0")}`,
  kind,
  title: `Source ${n}`,
  ids: {},
  authors: [],
  signals: {},
  found_via: ["test"],
  tier: { tier, reason: "test", by: "test" },
  ...(excluded ? { excluded_reason: excluded } : {}),
});
const topic = (id: string, over: Partial<CandidateTopic> = {}): CandidateTopic => ({
  id,
  title: `Topic ${id}`,
  audience: "new freelance designers",
  pillar: "Wealth",
  motive: "pain",
  ymyl: null,
  pain_point_ids: ["P01"],
  source_ids: ["S001", "S002", "S003", "S004"],
  ...over,
});
const dims = (score: number, ids = ["S010"]) =>
  Object.fromEntries(["pain_intensity", "buying_intent", "market_demand", "competition_gap", "specificity"].map((d) => [d, { score, source_ids: ids, reason: "r" }])) as never;

// S001-S004 research (T1, T2, T3, T4), S010-S017 community posts (T5), S020 web page T4.
const SOURCES = [src(1, "T1"), src(2, "T2", "guideline"), src(3, "T3"), src(4, "T4", "book"), ...Array.from({ length: 8 }, (_, i) => src(10 + i, "T5", "community_post")), src(20, "T4", "web_page"), src(30, "T2", "paper", "retracted")];

describe("hard filter", () => {
  it("skips YMYL, out-of-pillar and pleasure-only Topics before scoring, without needing their scores", () => {
    const r = scoreTopics({
      candidates: { topics: [topic("CT01", { ymyl: "tax" }), topic("CT02", { pillar: "none" }), topic("CT03", { motive: "pleasure" }), topic("CT04", { motive: "both" })] },
      scores: { scores: [{ topic_id: "CT04", research_source_ids: [], dimensions: dims(4) }] },
      sources: SOURCES,
    });
    expect(r.topics.map((t) => [t.topic.id, t.verdict, t.skipped_by_filter !== null])).toEqual([
      ["CT01", "skip", true],
      ["CT02", "skip", true],
      ["CT03", "skip", true],
      ["CT04", "build", false],
    ]);
    expect(r.topics[0]!.skipped_by_filter).toMatch(/YMYL \(tax\)/);
  });
});

describe("script dimensions", () => {
  it("Research Backing counts only T1–T3 Sources", () => {
    expect(researchBacking([]).score).toBe(1);
    expect(researchBacking([src(1, "T4"), src(2, "T5")]).score).toBe(1);
    expect(researchBacking([src(1, "T1")]).score).toBe(2);
    expect(researchBacking([src(1, "T1"), src(2, "T3"), src(3, "T2"), src(4, "T3")]).score).toBe(4);
    expect(researchBacking(Array.from({ length: 7 }, (_, i) => src(i, "T3"))).score).toBe(5);
  });

  it("Evidence Quality stays below the build bar when only community posts back a Topic", () => {
    const posts = Array.from({ length: 12 }, (_, i) => src(i, "T5", "community_post"));
    expect(evidenceQuality(posts).score).toBe(2);
    expect(evidenceQuality([src(1, "T1"), src(2, "T4", "book"), src(3, "T4", "web_page"), ...posts.slice(0, 5)]).score).toBe(5);
  });
});

describe("verdict and shortlist", () => {
  it("weights the seven dimensions, rates strong Topics with weak evidence as needs-more-evidence, and recommends the best build", () => {
    const r = scoreTopics({
      candidates: {
        topics: [
          topic("CT01"),
          topic("CT02"),
          topic("CT03", { source_ids: [] }),
          topic("CT04"),
        ],
      },
      scores: {
        scores: [
          { topic_id: "CT01", research_source_ids: [], dimensions: dims(4, ["S010", "S011", "S012", "S013", "S020"]) },
          { topic_id: "CT02", research_source_ids: [], dimensions: dims(5, ["S010", "S011", "S012", "S013", "S020"]) },
          { topic_id: "CT03", research_source_ids: [], dimensions: dims(5, ["S010"]) },
          { topic_id: "CT04", research_source_ids: [], dimensions: dims(2) },
        ],
      },
      sources: SOURCES,
    });
    const by = Object.fromEntries(r.topics.map((t) => [t.topic.id, t]));
    // CT02: 85% of weight at 5, Research Backing 3 (T1, T2, T3; 10%), Evidence Quality 5 (5%) -> 4.8.
    expect(by.CT02!.total).toBe(4.8);
    expect(by.CT02!.verdict).toBe("build");
    expect(by.CT03!.dimensions.evidence_quality!.score).toBe(1);
    expect(by.CT03!.verdict).toBe("needs_more_evidence");
    expect(by.CT04!.verdict).toBe("skip");
    expect(r.shortlist).toEqual(["CT02", "CT01", "CT03"]);
    expect(r.recommended).toBe("CT02");
    expect(r.short_of_minimum).toBe(true);
  });

  it("uses edited weights", () => {
    const only = { ...Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((k) => [k, 0])), research_backing: 1 } as typeof DEFAULT_WEIGHTS;
    const r = scoreTopics({ candidates: { topics: [topic("CT01")] }, scores: { scores: [{ topic_id: "CT01", research_source_ids: [], dimensions: dims(5) }] }, sources: SOURCES, weights: only });
    expect(r.topics[0]!.total).toBe(3);
  });
});

describe("citations", () => {
  it("refuses scores that cite missing or excluded Sources, or Topics without scores, listing every problem", () => {
    let message = "";
    try {
      scoreTopics({
        candidates: { topics: [topic("CT01"), topic("CT02")] },
        scores: { scores: [{ topic_id: "CT01", research_source_ids: [], dimensions: dims(4, ["S999", "S030"]) }, { topic_id: "CT09", research_source_ids: [], dimensions: dims(4) }] },
        sources: SOURCES,
      });
    } catch (e) {
      message = (e as Error).message;
    }
    for (const want of ["S999, which is not a Source", "S030, which was excluded: retracted", "unknown Topic CT09", "CT02 passed the hard filter but has no scores"]) expect(message).toContain(want);
  });
});

describe("flow script", () => {
  it("reads the step's input files and rejects a malformed Source", async () => {
    const files = { "candidate-topics.json": { topics: [topic("CT01")] }, "topic-scores.json": { scores: [{ topic_id: "CT01", research_source_ids: [], dimensions: dims(4) }] }, "sources.json": SOURCES };
    expect(((await scoringScripts.scoreTopics!(files)) as { recommended: string }).recommended).toBe("CT01");
    await expect(async () => scoringScripts.scoreTopics!({ ...files, "sources.json": [{ id: "S001" }] })).rejects.toThrow();
  });
});

describe("Topic gate decision", () => {
  const scored = () =>
    scoreTopics({
      candidates: { topics: [topic("CT01"), topic("CT02", { source_ids: [] }), topic("CT03", { ymyl: "debt_loans" })] },
      scores: { scores: [{ topic_id: "CT01", research_source_ids: [], dimensions: dims(4, ["S010", "S020"]) }, { topic_id: "CT02", research_source_ids: [], dimensions: dims(5, ["S010"]) }] },
      sources: SOURCES,
    });

  it("takes the recommended Topic when the gate is approved unedited, and lists the Sources it cites", () => {
    const s = scored();
    const r = confirmTopic(s, s);
    expect(r.selected_topic.topic.id).toBe("CT01");
    expect(r.overrode_recommendation).toBe(false);
    expect(Object.keys(r.cited_sources).sort()).toEqual(["S001", "S002", "S003", "S004", "S010", "S020"]);
  });

  it("re-ranks with the owner's weights, records an override and keeps only the selected Topic's Trends", () => {
    const weights = { ...DEFAULT_WEIGHTS, research_backing: 0, evidence_quality: 0 };
    const r = confirmTopic(scored(), { selected: "CT02", weights, trends: [{ topic_id: "CT02", file: "multiTimeline.csv", data: { type: "timeline" } }, { topic_id: "CT01", file: "x.csv", data: {} }] });
    expect(r.selected_topic.total).toBe(5);
    expect(r.overrode_recommendation).toBe(true);
    expect(r.trends.map((t) => t.file)).toEqual(["multiTimeline.csv"]);
  });

  it("refuses a Topic blocked by the hard filter or one that does not exist", () => {
    expect(() => confirmTopic(scored(), { selected: "CT03", weights: DEFAULT_WEIGHTS })).toThrow(/hard filter: YMYL/);
    expect(() => confirmTopic(scored(), { selected: "CT99", weights: DEFAULT_WEIGHTS })).toThrow(/does not exist/);
  });
});
