import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentInvoker, AgentResponse } from "../core/agent-call.ts";
import { loadFlow } from "../core/flow.ts";
import { decideGate, resumeRun, startRun, validateFlow, type RunnerDeps } from "../core/runner.ts";
import { RunStore } from "../core/state.ts";
import { OUTPUT_SCHEMAS } from "../schemas/registry.ts";
import { AGENT_DIMENSIONS, scoringScripts, type Shortlist } from "../scoring/topic.ts";
import type { Http } from "../sources/http.ts";
import { researchScripts } from "./flow-a.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url));

const LATE = "Every single month I chase three clients for invoices that are already sixty days overdue.";
const THREAD = "I lost a whole week of rent money because the agency paid me ninety days late again.";
const REVIEW = "The templates are generic and nothing explains how to actually ask for a deposit.";
const page = (title: string, body: string) =>
  `<html><head><title>${title}</title></head><body><article><h1>${title}</h1><p>${body} ${"Context that makes the page read like an article. ".repeat(4)}</p></article></body></html>`;
const PAGES: Record<string, string> = {
  "https://forum.example.org/late-pay": page("Late payment again", LATE),
  "https://forum.example.org/thread-1": page("Agency paid 90 days late", THREAD),
  "https://shop.example.org/invoice-kit": page("Freelance Invoice Kit $19", `Reviews: ${REVIEW}`),
};
const OPENALEX = {
  results: [
    { id: "https://openalex.org/W1", title: "Payment delays and financial strain among freelance workers: a cohort study", type: "article", publication_year: 2023, abstract_inverted_index: { Freelancers: [0], wait: [1] } },
    { id: "https://openalex.org/W2", title: "Late payment in the gig economy: a systematic review and meta-analysis", type: "review", publication_year: 2024 },
  ],
};
const http: Http = {
  get: async (url) => {
    if (url.startsWith("https://api.openalex.org/works")) return { status: 200, contentType: "application/json", body: Buffer.from(JSON.stringify(OPENALEX)) };
    const html = PAGES[url];
    return html ? { status: 200, contentType: "text/html", body: Buffer.from(html) } : { status: 404, contentType: "text/html", body: Buffer.from("") };
  },
};

let tmp: string;
let root: string;
let workspace: string;
let script: AgentResponse[];
const invoke: AgentInvoker = async (req) => {
  const next = script.shift();
  if (!next) throw new Error(`no scripted response for ${req.agent.contract.name}`);
  return next;
};
// Reports S1-S12 done, so any agent's mandatory steps are covered.
const trace = Array.from({ length: 12 }, (_, i) => ({ step: `S${i + 1}`, status: "done", evidence_ids: [] }));
const ok = (result: unknown): AgentResponse => ({ kind: "ok", output: { status: "ok", playbook_trace: trace, result } });

function deps(): RunnerDeps {
  const scripts = { ...researchScripts({ workspace, http: () => http, keys: () => ({ contactEmail: "test@example.org" }), now: () => new Date("2026-11-10T00:00:00Z") }), ...scoringScripts };
  return { root, workspace, registry: { schemas: OUTPUT_SCHEMAS, scripts, checks: {} }, invokeAgent: invoke };
}

// The real agents' playbooks and skills are stubs until Flow S forges them; the test marks them
// draft so the flow validates and the scripts can be checked end to end.
function unstub(dir: string) {
  for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile() || !/^(playbook|SKILL)\.md$/.test(e.name)) continue;
    const f = join(e.parentPath, e.name);
    writeFileSync(f, readFileSync(f, "utf8").replace(/^status: stub$/m, "status: draft"));
  }
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "pf-flow-a-"));
  root = join(tmp, "root");
  workspace = join(tmp, "workspace");
  for (const d of ["agents", "skills", "flows"]) cpSync(join(repo, d), join(root, d), { recursive: true });
  mkdirSync(workspace);
  script = [];
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const audiences = [
  { id: "A01", name: "Solo brand designers billing agencies", pillar: "Wealth", situation: "Agencies pay 60 to 90 days late." },
  { id: "A02", name: "Freelance copywriters on retainers", pillar: "Wealth", situation: "Retainers end without notice." },
  { id: "A03", name: "Freelance developers with RSI", pillar: "Health", situation: "Wrist pain from long sessions." },
];
const topic = (i: number, over: Record<string, unknown> = {}) => ({
  title: `Topic ${i}: getting agencies to pay on time`,
  audience: "Solo brand designers billing agencies",
  pillar: "Wealth",
  motive: "pain",
  ymyl: null,
  pain_point_ids: ["PP001", "PP002"],
  research_query: "freelance late payment",
  ...over,
});
const dims = (score: number, ids: string[]) =>
  Object.fromEntries(AGENT_DIMENSIONS.map((d) => [d, { score, source_ids: ids, reason: "r" }]));

describe("Flow A", () => {
  it("is runnable: every agent has a playbook and Skills that are not stubs", () => {
    expect(() => validateFlow(loadFlow(join(root, "flows", "flow-a.yaml")), deps())).not.toThrow();
  });

  it("asks for screenshots of the top Topics by total even when none reaches the build bar", () => {
    const t = (id: string, total: number | null, filtered = false) => ({ topic: { id, title: id, audience: "a" }, skipped_by_filter: filtered ? "YMYL" : null, dimensions: {}, total, verdict: "skip" });
    const ranked = { shortlist: [], topics: [t("CT01", 2.1), t("CT02", 3.05), t("CT03", null, true), t("CT04", 2.9), t("CT05", 1), t("CT06", 2.5), t("CT07", 2.4), t("CT08", 2.0)] };
    const plan = researchScripts({ workspace }).flowAMarketPlan!({ "work.json": workspace, "shortlist.json": ranked, "open.json": [], "competitors.json": { topics: [] } }) as { checklist: { topic_id: string }[] };
    expect(plan.checklist.map((c) => c.topic_id)).toEqual(["CT02", "CT04", "CT06", "CT07", "CT01"]);
  });

  it("records the YouTube channels behind each top Topic's videos, with hidden subscriber counts as unknown", async () => {
    const yt: Http = {
      get: async (url) => {
        const u = new URL(url);
        const json = (b: unknown) => ({ status: 200, contentType: "application/json", body: Buffer.from(JSON.stringify(b)) });
        if (u.pathname.endsWith("/search")) return json({ items: [{ id: { videoId: "v1" } }, { id: { videoId: "v2" } }] });
        if (u.pathname.endsWith("/videos"))
          return json({
            items: [
              { id: "v1", snippet: { title: "Client won&#39;t pay?", channelTitle: "Big", channelId: "UCbig", publishedAt: "2025-01-01T00:00:00Z" }, statistics: { viewCount: "50000" } },
              { id: "v2", snippet: { title: "Chasing invoices", channelTitle: "Hidden", channelId: "UChid", publishedAt: "2024-01-01T00:00:00Z" }, statistics: { viewCount: "900" } },
            ],
          });
        if (u.pathname.endsWith("/channels"))
          return json({
            items: [
              { id: "UChid", snippet: { title: "Hidden" }, statistics: { hiddenSubscriberCount: true, videoCount: "40" } },
              { id: "UCbig", snippet: { title: "Big" }, statistics: { subscriberCount: "120000", videoCount: "300" } },
            ],
          });
        return { status: 404, contentType: "text/plain", body: Buffer.from("") };
      },
    };
    const t = (id: string, total: number) => ({ topic: { id, title: `title ${id}`, audience: "a" }, skipped_by_filter: null, dimensions: {}, total, verdict: "skip" });
    const ranked = { shortlist: [], topics: Array.from({ length: 12 }, (_, i) => t(`CT${String(i + 1).padStart(2, "0")}`, 3 - i / 10)) };
    const run = (youtubeKey?: string) =>
      researchScripts({ workspace, http: () => yt, keys: () => ({ contactEmail: "x@example.org", ...(youtubeKey ? { youtubeKey } : {}) }) }).flowAChannels!({
        "work.json": workspace,
        "shortlist.json": ranked,
        "open.json": ranked.topics.map((x) => ({ id: x.topic.id })),
        "competitors.json": { topics: [{ topic_id: "CT01", searches: ["unpaid invoice"] }] },
      }) as Promise<{ channels: { topics: { topic_id: string; queries: string[]; channels: { title: string; subscribers: number | null; topic_videos: { source_id: string; title: string }[] }[] }[]; gaps: string[] }; open: { id: string }[] }>;

    const out = await run("k");
    expect(out.open.map((x) => x.id)).toEqual(ranked.topics.slice(0, 10).map((x) => x.topic.id));
    const ct01 = out.channels.topics[0]!;
    expect(ct01.queries).toEqual(["title CT01", "unpaid invoice"]);
    expect(ct01.channels.map((c) => [c.title, c.subscribers])).toEqual([["Big", 120000], ["Hidden", null]]);
    expect(ct01.channels[0]!.topic_videos[0]!.source_id).toMatch(/^S\d+$/);
    expect((await run()).channels.gaps).toEqual(["no YOUTUBE_API_KEY: channels not checked"]);
  });

  it("keeps only verbatim evidence, builds 30+ Candidate Topics, probes research, and reaches the Topic gate", async () => {
    unstub(root);
    const d = deps();
    const runId = startRun(join(root, "flows", "flow-a.yaml"), { seed: "freelancers" }, d);
    const store = RunStore.open(workspace, runId);

    script = [
      ok({
        audiences,
        signals: [
          { audience_id: "A01", url: "https://forum.example.org/late-pay", quote: LATE, kind: "complaint", found_via: "web search: freelancer late payment" },
          { audience_id: "A01", url: "https://forum.example.org/late-pay", quote: "A sentence that the page does not contain at all.", kind: "complaint", found_via: "x" },
          { audience_id: "A09", url: "https://forum.example.org/late-pay", quote: LATE, kind: "complaint", found_via: "x" },
        ],
        community: {
          youtube_queries: [{ audience_id: "A01", query: "freelance late payment" }],
          threads: [
            { audience_id: "A01", url: "https://forum.example.org/thread-1", found_via: "web search" },
            { audience_id: "A02", url: "https://forum.example.org/gone", found_via: "web search" },
          ],
        },
        gaps: [],
      }),
      ok({ themes: [{ audience_id: "A01", kind: "complaint", theme: "Agencies pay months late", quotes: [{ source_id: "S002", quote: THREAD }] }] }),
      ok({
        pain_points: [
          { audience_id: "A01", statement: "Agencies pay invoices 60+ days late", pillar: "Wealth", motive: "pain", pain_level: "worsening", buying_intent: "high", buying_intent_reason: "They buy invoice kits", evidence: [{ source_id: "S001", quote: LATE }, { source_id: "S002", quote: THREAD }] },
          { audience_id: "A01", statement: "Rent missed when agencies pay late", pillar: "Wealth", motive: "pain", pain_level: "worsening", buying_intent: "medium", buying_intent_reason: "They chase agencies", evidence: [{ source_id: "S002", quote: THREAD }] },
          { audience_id: "A02", statement: "Invented pain", pillar: "Wealth", motive: "pain", pain_level: "consistent", buying_intent: "low", buying_intent_reason: "x", evidence: [{ source_id: "S001", quote: "This quote is nowhere in the stored page text." }] },
        ],
      }),
      ok({
        topics: [
          ...Array.from({ length: 30 }, (_, i) => topic(i + 1)),
          topic(31, { pillar: "none" }),
          topic(32, { ymyl: "debt_loans" }),
          topic(33, { pain_point_ids: ["PP999"] }),
        ],
      }),
      ok({ topics: [{ topic_id: "CT01", searches: ["invoice kit freelancers"], products: [{ url: "https://shop.example.org/invoice-kit", title: "Kit", price: "$19", free: false, covers: "templates", weakness: "no deposit script" }, { url: "https://shop.example.org/dead", title: "Dead", price: null, free: true, covers: "x", weakness: null }, { url: "https://maker.gumroad.com/l/kit", title: "Gumroad kit", price: "$9", free: false, covers: "x", weakness: null }], gap: "deposit scripts" }] }),
      ok({
        scores: Array.from({ length: 30 }, (_, i) => ({ topic_id: `CT${String(i + 1).padStart(2, "0")}`, research_source_ids: i === 0 ? ["S003", "S004"] : [], dimensions: dims(i === 0 ? 5 : 4, ["S001", "S003"]) })),
      }),
    ];
    expect(await resumeRun(runId, d), store.run().error).toBe("waiting_for_gate");
    expect(store.status("marketplace-gate").state).toBe("awaiting_approval");

    // The owner saves two Gumroad screenshots for the first Topic and leaves Whop empty.
    const plan = store.output("market-plan") as { checklist: { topic_id: string; platforms: { platform: string; folder: string }[] }[]; open: { id: string }[] };
    expect(plan.checklist).toHaveLength(5);
    expect(plan.open.map((t) => t.id)).toEqual(plan.checklist.map((c) => c.topic_id));
    const gumroad = plan.checklist[0]!.platforms.find((p) => p.platform === "gumroad")!.folder;
    writeFileSync(join(gumroad, "a.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(gumroad, "b.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(gumroad, "notes.txt"), "not an image");
    decideGate(d, runId, "marketplace-gate", { approve: true });
    const listing = (source_id: string) => ({ source_id, position: 1, title: "Freelance Invoice Kit", price: "$19", rating_average: null, rating_count: "213", sales_or_members: null, format: "template", promo_label: null, review_quotes: [] });
    script = [
      ok({
        topics: [{ topic_id: "CT01", platform: "gumroad", listings: [listing("S006"), listing("S001")], reading: { signal: "s", shows: "s", does_not_prove: "sales", confidence: "low" } }],
        gaps: ["CT01 whop: not checked"],
      }),
      ok({ scores: plan.checklist.map((c, i) => ({ topic_id: c.topic_id, research_source_ids: i === 0 ? ["S003", "S004"] : [], dimensions: dims(i === 0 ? 5 : 4, i === 0 ? ["S001", "S006"] : ["S001"]) })) }),
    ];
    expect(await resumeRun(runId, d), store.run().error).toBe("waiting_for_gate");
    expect(store.status("topic-gate").state).toBe("awaiting_approval");
    const gather = store.output("gather-web") as { signals: unknown[]; dropped: { what: string; reason: string }[]; errors: string[]; community: { sources: { source_id: string }[] } };
    expect(gather.signals).toHaveLength(1);
    expect(gather.dropped.map((x) => x.reason).join("|")).toMatch(/quote not found verbatim.*unknown audience A09.*404/);
    expect(gather.errors.join()).toMatch(/no YOUTUBE_API_KEY/);
    expect(gather.community.sources.map((s) => s.source_id)).toEqual(["S002"]);

    const shots = store.output("screenshots") as { index: { screenshots: { source_id: string; file: string }[]; missing: string[] } };
    expect(shots.index.screenshots.map((x) => x.file)).toEqual(["S006.png", "S007.png"]);
    expect(shots.index.missing).toContain(`${plan.checklist[0]!.topic_id} whop`);
    expect(readdirSync(join(store.stepDir("marketplace"), "screenshots")).sort()).toEqual(["S006.png", "S007.png"]);
    const market = store.output("check-marketplace") as { marketplace: { topics: { listings: { source_id: string }[] }[] }; dropped: { reason: string }[] };
    expect(market.marketplace.topics[0]!.listings.map((l) => l.source_id)).toEqual(["S006"]);
    expect(market.dropped.map((x) => x.reason)).toEqual(["S001 is not a screenshot from the gate"]);

    const pains = store.output("check-pain") as { pain_points: { id: string; frequency: number }[]; dropped: { reason: string }[] };
    expect(pains.pain_points.map((p) => [p.id, p.frequency])).toEqual([["PP001", 2], ["PP002", 1]]);
    expect(pains.dropped.map((x) => x.reason)).toContain("no evidence survived");

    const cands = store.output("candidates") as { count: number; open: { id: string; probe: { id: string }[] }[]; filtered: { id: string; reason: string }[]; candidates: { topics: { id: string; source_ids: string[] }[] } };
    expect(cands.count).toBe(32);
    expect(cands.filtered.map((f) => f.id)).toEqual(["CT31", "CT32"]);
    expect(cands.candidates.topics[0]!.source_ids).toEqual(["S001", "S002"]);
    expect(cands.open[0]!.probe.map((p) => p.id)).toEqual(["S003", "S004"]);

    const comp = store.output("check-competitors") as { competitors: { topics: { products: { source_id: string }[] }[] }; dropped: { what: string; reason: string }[] };
    expect(comp.competitors.topics[0]!.products.map((p) => p.source_id)).toEqual(["S005"]);
    expect(comp.dropped.find((x) => x.what.includes("gumroad"))!.reason).toMatch(/forbids automated access/);
    const ranked = store.output("rank-final") as Shortlist;
    const ct01 = ranked.topics.find((t) => t.topic.id === "CT01")!;
    const ct02 = ranked.topics.find((t) => t.topic.id === "CT02")!;
    expect(ct01.dimensions.research_backing!.score).toBeGreaterThan(ct02.dimensions.research_backing!.score);
    expect(ranked.recommended).toBe("CT01");
    expect(ct01.dimensions.buying_intent!.source_ids).toEqual(["S001", "S006"]);
    expect(ct01.dimensions.pain_intensity!.source_ids).toEqual(["S001", "S003"]);
    expect(ranked.shortlist.length).toBeGreaterThanOrEqual(5);
    expect(ranked.shortlist.length).toBeLessThanOrEqual(10);

    decideGate(d, runId, "topic-gate", { approve: true });
    expect(await resumeRun(runId, d)).toBe("done");
    expect((store.output("confirm") as { selected_topic: { topic: { id: string } } }).selected_topic.topic.id).toBe("CT01");
  });
});
