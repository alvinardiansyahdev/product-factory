// Builds the topic-scorer eval from a real Flow A run's first scoring step:
//   npx tsx evals/topic-scorer-build.ts workspace/runs/<run>/steps/score
// Four real Topics plus two twins of CT01 built to be weaker (thinner pain evidence; a broad
// audience), so the sanity ordering is known without a label. Repeated x3 for the spread bar.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_DIMENSIONS } from "../src/scoring/topic.ts";
import type { EvalCase } from "../src/core/eval.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const step = process.argv[2];
if (!step) throw new Error("usage: npx tsx evals/topic-scorer-build.ts <score step dir>");
const read = (f: string) => JSON.parse(readFileSync(join(step, f), "utf8"));

type Topic = { id: string; title: string; audience: string; pain_point_ids: string[]; source_ids: string[]; probe: { id: string }[] };
type Pain = { id: string; pain_level: string; buying_intent: string; buying_intent_reason: string; evidence: { source_id: string }[]; frequency: number };
const REAL = ["CT01", "CT05", "CT14", "CT25"];
const topics = (read("topics.json") as Topic[]).filter((t) => REAL.includes(t.id));
const pains = (read("pain-points.json") as { pain_points: Pain[] }).pain_points;
const comp = (read("competitors.json") as { topics: { topic_id: string }[] }).topics;
const ct01 = topics.find((t) => t.id === "CT01")!;
const pp = pains.find((p) => p.id === ct01.pain_point_ids[0])!;

const thin: Pain = { ...pp, id: "PP091", pain_level: "consistent", buying_intent: "low", buying_intent_reason: "One comment describes the problem; it shows no money, time or search spent.", evidence: pp.evidence.slice(0, 1), frequency: 1 };
const twins: Topic[] = [
  { ...ct01, id: "CT91", title: "Getting paid when one client is slow with an invoice", pain_point_ids: [thin.id], source_ids: [thin.evidence[0]!.source_id] },
  { ...ct01, id: "CT92", title: "Getting paid for your work", audience: "people who do any kind of paid work" },
];
const allTopics = [...topics, ...twins];
const usedPains = [...pains.filter((p) => allTopics.some((t) => t.pain_point_ids.includes(p.id))), thin];
const usedComp = [...comp.filter((c) => REAL.includes(c.topic_id)), ...twins.map((t) => ({ ...comp.find((c) => c.topic_id === "CT01")!, topic_id: t.id }))];

const ids = new Set<string>();
const collect = (v: unknown): void => {
  if (typeof v === "string" && /^S\d+$/.test(v)) ids.add(v);
  else if (Array.isArray(v)) v.forEach(collect);
  else if (v && typeof v === "object") Object.values(v).forEach(collect);
};
collect([allTopics, usedPains, usedComp]);
const sources = (read("sources.json") as { id: string }[]).filter((s) => ids.has(s.id));

const dir = join(root, "evals", "fixtures", "topic-scorer");
mkdirSync(dir, { recursive: true });
const files = { "topics.json": allTopics, "pain-points.json": { pain_points: usedPains }, "competitors.json": { topics: usedComp }, "sources.json": sources };
for (const [f, v] of Object.entries(files)) writeFileSync(join(dir, f), `${JSON.stringify(v, null, 1)}\n`);

const c: EvalCase = {
  id: "freelancers-six-topics",
  task: "Score each Topic in topics.json on the six agent dimensions, and pick the probe papers that study its problem.",
  brief: "Four Topics from the 2026-11-15 freelancers run plus two weaker twins of CT01: CT91 (one comment, no spending) and CT92 (a broad audience).",
  inputs: Object.fromEntries(Object.keys(files).map((f) => [f, { $file: `evals/fixtures/topic-scorer/${f}` }])),
  expect: [
    { path: "scores_cite_inputs", op: "check", value: null, why: "Contract: every score cites existing Sources (scoring-rubric R1)." },
    {
      path: "ordered",
      op: "check",
      value: [
        { low: "CT91", high: "CT01", dims: ["pain_intensity", "buying_intent"] },
        { low: "CT92", high: "CT01", dims: ["specificity"] },
      ],
      why: "Seeded: CT91 keeps one of CT01's quotes and no spending (R5, R7, R12); CT92 widens the audience to anyone paid (R10).",
    },
  ],
  spread: { paths: allTopics.flatMap((t) => AGENT_DIMENSIONS.map((d) => `scores[topic_id=${t.id}].dimensions.${d}.score`)), max: 1 },
};
mkdirSync(join(root, "evals", "topic-scorer"), { recursive: true });
writeFileSync(join(root, "evals", "topic-scorer", "cases.jsonl"), `${JSON.stringify(c)}\n`);
console.log(`evals/topic-scorer: ${allTopics.length} Topics, ${usedPains.length} Pain Points, ${sources.length} Sources, ${c.spread!.paths.length} spread paths`);
