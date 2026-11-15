import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Blueprint } from "../schemas/flow-b.ts";
import { blueprintChecks, flowBScripts } from "./flow-b.ts";

const RUN = "20261114T115841-flow-a-09f2";
const ev = (text: string, ids: string[] = ["S001"]) => ({ text, source_ids: ids, gap: false });

export const sampleBlueprint = (): Blueprint => ({
  topic_id: "CT05",
  audience: {
    ladder: [
      { rung: "Broad", who: "freelancers", qualifiers_added: [] },
      { rung: "Specific", who: "solo freelancers who chase overdue invoices by hand", qualifiers_added: ["solo", "chase by hand"] },
    ],
    who: "solo freelancers who chase overdue invoices by hand",
    verdict: "about_right",
    ratio_estimate: null,
    signals: [{ signal: "people ask how others handle late payers", source_ids: ["S001"], limit: "one forum thread" }],
    warnings: [],
  },
  point_a: {
    feels: ev("mentally exhausted by chasing"),
    fears: ev("losing a decent-paying client", ["S002"]),
    avoids: { text: "no evidence on what they avoid", source_ids: [], gap: true },
    self_image: ev("too awkward to ask for money"),
    failed_fixes: [],
    doubts: [],
  },
  point_b: { result: "every overdue invoice gets a scheduled follow-up", self_view: "a professional who gets paid", observable_as: "a ledger with a date on each invoice" },
  transformation: "From chasing by memory to a fixed follow-up routine.",
  steps: [{ if_then: "When an invoice is 1 day late, I send reminder 1 from the template." }],
  time_to_result: { claim: "the first reminder goes out today", reasoning: "the template is ready to send" },
  first_win: { what: "first reminder sent", when: "within 15 minutes", if_then: "When I open the ledger, I send reminder 1." },
  positioning: {
    job: "get paid for finished work",
    alternatives: [{ name: "doing nothing", leaves_unsolved: "money stays late", source_ids: ["S001"] }],
    unique_value: "tool-free routine",
    category_frame: "follow-up system",
    demand_verdict: "weak",
    claim: "A tool-free follow-up routine for freelancers who chase by hand.",
    test: "ask five freelancers whether they would use it this week",
  },
  promise: {
    sentence: "I help solo freelancers who chase overdue invoices by hand, with late payments that pile up every month, get to a follow-up on every overdue invoice, in one afternoon.",
    slots: [
      { slot: "who", wording: "solo freelancers who chase overdue invoices by hand", from: "audience.who" },
      { slot: "problem", wording: "late payments that pile up every month", from: "point_a.feels" },
      { slot: "result", wording: "a follow-up on every overdue invoice", from: "point_b.result" },
      { slot: "time", wording: "in one afternoon", from: "time_to_result" },
    ],
    usp: "A ledger and five reminder templates, no software.",
    claim_check: [{ claim: "set up in one afternoon", kind: "objective", evidence: "the product has five templates and one ledger", source_ids: [], verdict: "keep", counter_evidence: null, review_flag: null }],
  },
  format: { choice: "digital_asset", reason: "the buyer uses the ledger and templates directly" },
  sections: [
    { id: "SEC01", title: "Send your first reminder", delivers: "reminder 1 template", ends_in: "a sent reminder", length: "2 pages", moves_toward: "first_win" },
    { id: "SEC02", title: "The follow-up ledger", delivers: "ledger", ends_in: "every invoice dated", length: "1 sheet", moves_toward: "point_b" },
  ],
  cut_list: [{ topic: "suing a client", why: "legal advice is out of scope" }],
  open_flags: [],
  watch_after_launch: ["buyer questions on tone"],
});

function fakeFlowA(workspace: string, ymyl: unknown = null) {
  const steps = join(workspace, "runs", RUN, "steps");
  const put = (step: string, out: unknown) => {
    mkdirSync(join(steps, step), { recursive: true });
    writeFileSync(join(steps, step, "output.json"), JSON.stringify(out));
  };
  put("confirm", {
    selected_topic: {
      topic: { id: "CT05", title: "Overdue invoices", audience: "solo freelancers", ymyl, pain_point_ids: ["PP002"], source_ids: ["S001"] },
      dimensions: { market_demand: { score: 4, source_ids: ["S003"], reason: "x" } },
    },
  });
  put("check-pain", {
    pain_points: [
      { id: "PP001", audience_id: "A01", evidence: [{ source_id: "S002" }] },
      { id: "PP002", audience_id: "A01", evidence: [{ source_id: "S001" }] },
      { id: "PP009", audience_id: "A07", evidence: [{ source_id: "S009" }] },
    ],
  });
  put("check-competitors", { competitors: { topics: [{ topic_id: "CT05", products: [] }, { topic_id: "CT01", products: [{ source_id: "S008" }] }] }, sources: [{ id: "S001" }, { id: "S002" }, { id: "S008" }, { id: "S009" }] });
  put("channels", { sources: [{ id: "S001" }, { id: "S002" }, { id: "S003" }, { id: "S008" }, { id: "S009" }] });
}

describe("Flow B scripts", () => {
  it("loads the Selected Topic, its audience's Pain Points and only the Sources they cite", () => {
    const ws = mkdtempSync(join(tmpdir(), "pf-b-"));
    fakeFlowA(ws);
    const out = flowBScripts({ workspace: ws }).flowBLoad!({ "run-input.json": { flow_a_run: RUN } }) as { pain_points: { id: string; linked_to_topic: boolean }[]; sources: { id: string }[]; competitors: unknown[] };
    expect(out.pain_points.map((p) => [p.id, p.linked_to_topic])).toEqual([
      ["PP001", false],
      ["PP002", true],
    ]);
    expect(out.competitors).toHaveLength(1);
    expect(out.sources.map((s) => s.id)).toEqual(["S001", "S002", "S003"]);
  });

  it("refuses a YMYL Topic (ADR 0006)", () => {
    const ws = mkdtempSync(join(tmpdir(), "pf-b-"));
    fakeFlowA(ws, { area: "finance" });
    expect(() => flowBScripts({ workspace: ws }).flowBLoad!({ "run-input.json": { flow_a_run: RUN } })).toThrow(/YMYL/);
  });

  it("rejects a Blueprint that cites a Source the strategist was not given, and saves the approved edit", async () => {
    const ws = mkdtempSync(join(tmpdir(), "pf-b-"));
    fakeFlowA(ws);
    const s = flowBScripts({ workspace: ws });
    const loaded = s.flowBLoad!({ "run-input.json": { flow_a_run: RUN } });
    const bad = sampleBlueprint();
    bad.point_a.feels.source_ids = ["S999"];
    await expect(async () => s.flowBCheck!({ "loaded.json": loaded, "blueprint.json": bad })).rejects.toThrow(/S999/);
    const checked = (await s.flowBCheck!({ "loaded.json": loaded, "blueprint.json": sampleBlueprint() })) as { blueprint: Blueprint };
    const edited = { ...checked, blueprint: { ...checked.blueprint, open_flags: ["owner: price at $9"] } };
    const saved = (await s.flowBSave!({ "checked.json": checked, "decision.json": { approved: edited } })) as { product_dir: string };
    expect(JSON.parse(readFileSync(join(saved.product_dir, "blueprint.json"), "utf8")).blueprint.open_flags).toEqual(["owner: price at $9"]);
  });
});

describe("blueprintConsistent", () => {
  const check = blueprintChecks.blueprintConsistent!;
  it("passes the sample", () => expect(check(sampleBlueprint())).toEqual([]));
  it("names each broken house rule", () => {
    const bp = sampleBlueprint();
    bp.point_a.fears = { text: "x", source_ids: [], gap: false };
    bp.promise.usp = "Guaranteed to get you paid overnight.";
    bp.promise.claim_check[0]!.evidence = null;
    bp.sections = [bp.sections[1]!, { ...bp.sections[1]!, id: "SEC02", moves_toward: "point_b" }, { ...bp.sections[0]!, id: "SEC03" }];
    const problems = check(bp).join("\n");
    expect(problems).toMatch(/point_a.fears/);
    expect(problems).toMatch(/guarantee/);
    expect(problems).toMatch(/overnight/);
    expect(problems).toMatch(/kept as objective with no evidence/);
    expect(problems).toMatch(/SEC02: Section ids must run/);
    expect(problems).toMatch(/first win must come in SEC01 or SEC02/);
  });
});
