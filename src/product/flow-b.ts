import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { CheckFn, ScriptFn } from "../core/registry.ts";
import { Blueprint } from "../schemas/flow-b.ts";

// Flow B scripts. `flowBLoad` reads a finished Flow A run and hands the product-strategist only
// the Selected Topic, its audience's Pain Points, the competitor map for that Topic and the
// Sources those cite. `flowBCheck` checks every cited id exists; `flowBSave` writes the approved
// Blueprint to workspace/products/<topic id>/.

type SourceLike = { id: string };
type PainPoint = { id: string; audience_id: string; evidence: { source_id: string }[] };
type CompetitorTopic = { topic_id: string; products: { source_id?: string | null }[] };
type Selected = { topic: { id: string; title: string; audience: string; ymyl: unknown; pain_point_ids: string[]; source_ids: string[] }; dimensions: Record<string, { source_ids: string[] } | null> };

const RunInput = z.strictObject({ flow_a_run: z.string().regex(/^\d{8}T\d{6}-flow-a-[0-9a-f]{4}$/) });

const readStep = (dir: string, step: string) => {
  const file = join(dir, "steps", step, "output.json");
  if (!existsSync(file)) throw new Error(`Flow A step ${step} has no output: ${file}`);
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
};

const sourceIdsIn = (value: unknown): string[] => JSON.stringify(value).match(/\bS\d{3,}\b/g) ?? [];

export function loadFlowA(workspace: string, runInput: unknown) {
  const { flow_a_run } = RunInput.parse(runInput);
  const dir = join(workspace, "runs", flow_a_run);
  const confirm = readStep(dir, "confirm") as { selected_topic: Selected };
  const selected = confirm.selected_topic;
  // ADR 0006: YMYL Topics are banned system-wide.
  if (selected.topic.ymyl) throw new Error(`Topic ${selected.topic.id} is YMYL (${JSON.stringify(selected.topic.ymyl)}); ADR 0006 bars it`);
  const allPain = (readStep(dir, "check-pain") as { pain_points: PainPoint[] }).pain_points;
  const linked = new Set(selected.topic.pain_point_ids);
  const audiences = new Set(allPain.filter((p) => linked.has(p.id)).map((p) => p.audience_id));
  const painPoints = allPain.filter((p) => linked.has(p.id) || audiences.has(p.audience_id)).map((p) => ({ ...p, linked_to_topic: linked.has(p.id) }));
  const comp = readStep(dir, "check-competitors") as { competitors: { topics: CompetitorTopic[] }; sources: SourceLike[] };
  const competitors = comp.competitors.topics.filter((t) => t.topic_id === selected.topic.id);
  const pool = new Map<string, SourceLike>();
  for (const step of ["check-competitors", "channels", "check-marketplace"]) {
    const out = existsSync(join(dir, "steps", step, "output.json")) ? (readStep(dir, step) as { sources?: SourceLike[] }) : {};
    for (const s of out.sources ?? []) pool.set(s.id, s);
  }
  const wanted = new Set([...sourceIdsIn(selected), ...sourceIdsIn(painPoints), ...sourceIdsIn(competitors)]);
  const missing = [...wanted].filter((id) => !pool.has(id));
  if (missing.length) throw new Error(`Flow A run ${flow_a_run} cites Sources it does not hold: ${missing.join(", ")}`);
  return {
    flow_a_run,
    selected_topic: selected,
    pain_points: painPoints,
    competitors,
    sources: [...wanted].sort().map((id) => pool.get(id)!),
  };
}

const sourceIdsOf = (bp: Blueprint) => sourceIdsIn(bp);

export function checkBlueprintRefs(bp: Blueprint, sources: SourceLike[], topicId: string): string[] {
  const known = new Set(sources.map((s) => s.id));
  return [
    ...(bp.topic_id === topicId ? [] : [`topic_id ${bp.topic_id} is not the Selected Topic ${topicId}`]),
    ...[...new Set(sourceIdsOf(bp))].filter((id) => !known.has(id)).map((id) => `cites ${id}, which is not in sources.json`),
  ];
}

// Words the product-promise Skill (R12, R13) flags in any promise or USP.
const HIGH_RISK = [/\bguarantee(d|s)?\b/i, /\bovernight\b/i, /\b100\s?%/i, /\brisk[- ]free\b/i, /\banyone\b/i, /\$\s?\d/, /\bcure[sd]?\b/i, /\beffortless(ly)?\b/i];

export const blueprintChecks: Record<string, CheckFn> = {
  blueprintConsistent: (out) => {
    const r = Blueprint.safeParse(out);
    if (!r.success) return ["not a Blueprint"];
    const bp = r.data;
    const pointA = Object.entries(bp.point_a).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x, i) => [`${k}[${i}]`, x] as const) : [[k, v] as const]));
    const slots = bp.promise.slots.map((s) => s.slot);
    const ids = bp.sections.map((s) => s.id);
    const firstWinAt = bp.sections.findIndex((s) => s.moves_toward === "first_win");
    return [
      ...pointA.filter(([, v]) => !v.gap && v.source_ids.length === 0).map(([k]) => `point_a.${k}: cite a Source or mark it as a gap`),
      ...(new Set(slots).size === 4 ? [] : ["promise.slots: give who, problem, result and time once each"]),
      ...(bp.promise.slots.find((s) => s.slot === "who")?.wording === bp.audience.who ? [] : ["promise.slots who must equal audience.who"]),
      ...bp.promise.slots.filter((s) => !bp.promise.sentence.toLowerCase().includes(s.wording.toLowerCase())).map((s) => `promise.sentence does not contain the ${s.slot} wording`),
      ...HIGH_RISK.filter((re) => re.test(bp.promise.sentence) || re.test(bp.promise.usp)).map((re) => `promise or USP uses high-risk wording ${re.source}; rewrite it (product-promise R13)`),
      ...bp.promise.claim_check
        .filter((c) => c.kind === "objective" && c.verdict === "keep" && !c.evidence)
        .map((c) => `claim "${c.claim}" is kept as objective with no evidence`),
      ...(new Set(ids).size === ids.length ? [] : ["sections: ids must be unique"]),
      ...ids.map((id, i) => (id === `SEC${String(i + 1).padStart(2, "0")}` ? null : `${id}: Section ids must run SEC01, SEC02, ... in order`)).filter((x): x is string => !!x),
      ...(firstWinAt >= 0 && firstWinAt <= 1 ? [] : ["sections: the first win must come in SEC01 or SEC02 (dense-product R6)"]),
    ];
  },
};

export function flowBScripts(env: { workspace: string }): Record<string, ScriptFn> {
  return {
    flowBLoad: (inputs) => loadFlowA(env.workspace, inputs["run-input.json"]),
    // inputs: loaded.json (flowBLoad output), blueprint.json (the strategist's result).
    flowBCheck: (inputs) => {
      const loaded = inputs["loaded.json"] as ReturnType<typeof loadFlowA>;
      const bp = Blueprint.parse(inputs["blueprint.json"]);
      const problems = checkBlueprintRefs(bp, loaded.sources, loaded.selected_topic.topic.id);
      if (problems.length) throw new Error(`Blueprint references fail: ${problems.join("; ")}`);
      return { blueprint: bp, topic: loaded.selected_topic.topic, flow_a_run: loaded.flow_a_run, sources: loaded.sources };
    },
    // inputs: checked.json (flowBCheck output), decision.json (the Blueprint gate's output).
    flowBSave: (inputs) => {
      const checked = inputs["checked.json"] as { blueprint: Blueprint; topic: { id: string }; flow_a_run: string; sources: SourceLike[] };
      const approved = (inputs["decision.json"] as { approved: unknown }).approved as { blueprint?: unknown } | null;
      const bp = Blueprint.parse(approved && typeof approved === "object" && "blueprint" in approved ? approved.blueprint : checked.blueprint);
      const problems = [...checkBlueprintRefs(bp, checked.sources, checked.topic.id), ...blueprintChecks.blueprintConsistent!(bp)];
      if (problems.length) throw new Error(`the edited Blueprint fails: ${problems.join("; ")}`);
      const dir = join(env.workspace, "products", checked.topic.id);
      mkdirSync(dir, { recursive: true });
      const record = { blueprint: bp, flow_a_run: checked.flow_a_run, approved_at: new Date().toISOString() };
      writeFileSync(join(dir, "blueprint.json"), JSON.stringify(record, null, 2));
      return { product_dir: dir, ...record };
    },
  };
}
