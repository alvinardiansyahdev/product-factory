import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decideGate, resumeRun, startRun, type RunnerDeps } from "../core/runner.ts";
import type { Registry } from "../core/registry.ts";
import { createApp } from "../server/app.ts";
import type { StepDetail } from "../server/api-types.ts";
import type { Source } from "../sources/model.ts";
import { DEFAULT_WEIGHTS, scoringScripts } from "./topic.ts";

const FLOW = `name: topic-gate
description: score, let the owner choose, confirm
steps:
  - id: score
    kind: script
    script: scoreTopics
    inputs:
      candidate-topics.json: run.input.candidates
      topic-scores.json: run.input.scores
      sources.json: run.input.sources
  - id: topic-gate
    kind: gate
    prompt: Pick the Topic to build.
    show: steps.score.output
    view: topic-shortlist
  - id: confirm
    kind: script
    script: confirmTopic
    inputs:
      shortlist.json: steps.score.output
      decision.json: steps.topic-gate.output
`;

const source = (id: string, tier: "T1" | "T5", kind: Source["kind"]): Source => ({ id, kind, title: id, ids: { url: `https://example.org/${id}` }, authors: [], signals: {}, found_via: ["t"], tier: { tier, reason: "t", by: "t" } });
const dims = (score: number) =>
  Object.fromEntries(["pain_intensity", "buying_intent", "market_demand", "competition_gap", "specificity"].map((d) => [d, { score, source_ids: ["S002"], reason: "r" }]));
const topic = (id: string) => ({ id, title: id, audience: "a", pillar: "Wealth", motive: "pain", ymyl: null, pain_point_ids: [], source_ids: ["S001"] });
const INPUT = {
  candidates: { topics: [topic("CT01"), topic("CT02")] },
  scores: { scores: [{ topic_id: "CT01", research_source_ids: [], dimensions: dims(5) }, { topic_id: "CT02", research_source_ids: [], dimensions: dims(4) }] },
  sources: [source("S001", "T1", "paper"), source("S002", "T5", "community_post")],
};

let tmp: string;
let deps: RunnerDeps;
const registry: Registry = { schemas: {}, scripts: scoringScripts, checks: {} };

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "pf-topic-"));
  for (const d of ["flows", "skills", "agents"]) mkdirSync(join(tmp, "root", d), { recursive: true });
  writeFileSync(join(tmp, "root", "flows", "topic-gate.yaml"), FLOW);
  deps = { root: join(tmp, "root"), workspace: join(tmp, "workspace"), registry, invokeAgent: async () => ({ kind: "error", message: "no agents" }) as never };
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("Topic gate in a flow", () => {
  it("shows the Shortlist on the topic-shortlist screen and confirms the owner's override with their weights", async () => {
    const runId = startRun(join(deps.root, "flows", "topic-gate.yaml"), INPUT, deps);
    expect(await resumeRun(runId, deps)).toBe("waiting_for_gate");

    const app = createApp({ workspace: deps.workspace, roots: [{ name: "main", dir: deps.root, registry: async () => registry }], drive: () => {}, allowedHosts: ["127.0.0.1:4317"] });
    const res = await app.request(`/api/runs/${runId}/step?path=topic-gate`, { headers: { host: "127.0.0.1:4317" } });
    const detail = (await res.json()) as StepDetail;
    expect(detail.gate?.view).toBe("topic-shortlist");
    expect(detail.gate?.show).toMatchObject({ recommended: "CT01", shortlist: ["CT01", "CT02"] });

    decideGate(deps, runId, "topic-gate", { approve: true, edited: { selected: "CT02", weights: DEFAULT_WEIGHTS, trends: [] } });
    expect(await resumeRun(runId, deps)).toBe("done");
    const out = JSON.parse(readFileSync(join(deps.workspace, "runs", runId, "steps", "confirm", "output.json"), "utf8"));
    expect(out.selected_topic.topic.id).toBe("CT02");
    expect(out.overrode_recommendation).toBe(true);
    expect(Object.keys(out.cited_sources).sort()).toEqual(["S001", "S002"]);
  });
});
