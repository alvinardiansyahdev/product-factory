import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { productHtml, productMarkdown } from "../export/render.ts";
import { SourceRegistry } from "../sources/store.ts";
import { sampleBlueprint } from "./flow-b.test.ts";
import { productEvalChecks } from "./evals.ts";
import { flowCChecks, flowCScripts } from "./flow-c.ts";

function product() {
  const ws = mkdtempSync(join(tmpdir(), "pf-c-"));
  mkdirSync(join(ws, "products", "CT05"), { recursive: true });
  writeFileSync(join(ws, "products", "CT05", "blueprint.json"), JSON.stringify({ blueprint: sampleBlueprint() }));
  const s = flowCScripts({ workspace: ws, keys: () => ({ contactEmail: "test@example.org" }) });
  const loaded = s.flowCLoad!({ "run-input.json": { product: "CT05", title: "Get Paid From Abroad" } }) as { work: { work_dir: string }; sections: { id: string }[]; charter: Record<string, unknown>; title: string };
  const reg = new SourceRegistry(loaded.work.work_dir, { file: "sources.json", textDir: join(loaded.work.work_dir, "text") });
  const add = (title: string, kind: "paper" | "community_post", text: string) => {
    const { id } = reg.add({ kind, title, ids: { url: `https://example.org/${encodeURIComponent(title)}` }, authors: [], found_via: "test", signals: {} });
    reg.saveText({ source_id: id, origin: "test", segments: [{ locator: "p.1", text }] });
    return id;
  };
  const paper = add("Late payment study", "paper", "Firms that sent a reminder within seven days of the due date were paid sooner on average than firms that waited.");
  const forum = add("Forum thread", "community_post", "I always find chasing late payments super awkward and I put it off for weeks.");
  reg.save();
  return { s, loaded, paper, forum };
}

describe("Flow C scripts", () => {
  it("loads the approved Blueprint and splits off the Sections", () => {
    const { loaded } = product();
    expect(loaded.sections.map((x) => x.id)).toEqual(["SEC01", "SEC02"]);
    expect(loaded.charter).not.toHaveProperty("sections");
    expect(loaded.title).toBe("Get Paid From Abroad");
  });

  const claim = (id: string, kind: string, source_id: string, quote: string) => ({ id, claim: "x", kind, support: [{ source_id, quote }], best_tier: "T3", agreement: "single_source", counter: null, use: "state", wording_limit: "one study" });
  const vet = (s: ReturnType<typeof product>["s"], work: unknown, ids: string[], decisions: { source_id: string; decision: "include" | "exclude"; tier: string }[]) =>
    s.flowCApplyVetting!({
      "work.json": work,
      "pack.json": { pack: ids.map((id) => ({ id })) },
      "vetted-source-pack.json": { decisions: decisions.map((d) => ({ ...d, who: "w", lateral_check: "l", conflicts: null, recency: null, reason: "r" })), gaps: [] },
    }) as { sources: { id: string; tier: string }[]; excluded: { source_id: string }[]; unvetted: string[] };

  it("refuses a claim whose Source tier is still a heuristic guess (ADR 0002)", () => {
    const { s, loaded, paper } = product();
    const out = s.flowCCheckClaims!({
      "work.json": loaded.work,
      "claims-table.json": { section_id: "SEC01", claims: [claim("C01", "causal", paper, "sent a reminder within seven days of the due date were paid sooner")], unanswered: [] },
    }) as { claims_table: { claims: unknown[] }; dropped: { reason: string }[] };
    expect(out.claims_table.claims).toEqual([]);
    expect(out.dropped[0]!.reason).toMatch(/heuristic/);
  });

  it("applies the vetter's tiers and drops its exclusions for this Section only", () => {
    const { s, loaded, paper, forum } = product();
    const out = vet(s, loaded.work, [paper, forum], [
      { source_id: paper, decision: "include", tier: "T3" },
      { source_id: forum, decision: "exclude", tier: "T5" },
    ]);
    expect(out.sources.map((x) => x.id)).toEqual([paper]);
    expect(out.excluded.map((x) => x.source_id)).toEqual([forum]);
    expect(out.unvetted).toEqual([]);
    const reg = new SourceRegistry(loaded.work.work_dir, { file: "sources.json", textDir: join(loaded.work.work_dir, "text") });
    expect(reg.get(forum)!.excluded_reason).toBeUndefined();
  });

  it("keeps verbatim support, bars T5 from facts, and drops claims left with nothing", () => {
    const { s, loaded, paper, forum } = product();
    vet(s, loaded.work, [paper], [{ source_id: paper, decision: "include", tier: "T3" }]);
    const out = s.flowCCheckClaims!({
      "work.json": loaded.work,
      "claims-table.json": {
        section_id: "SEC01",
        claims: [
          claim("C01", "causal", paper, "sent a reminder within seven days of the due date were paid sooner"),
          claim("C02", "fact", forum, "I always find chasing late payments super awkward"),
          claim("C03", "how_to", paper, "this sentence is nowhere in the source text at all"),
        ],
        unanswered: [],
      },
    }) as { claims_table: { claims: { id: string }[] }; dropped: { claim_id: string; reason: string }[] };
    expect(out.claims_table.claims.map((c) => c.id)).toEqual(["C01"]);
    expect(out.dropped.find((d) => d.claim_id === "C02")!.reason).toMatch(/T5/);
    expect(out.dropped.find((d) => d.claim_id === "C03")!.reason).toMatch(/word for word/);
  });

  it("turns claim markers into Source refs and refuses unknown claims", async () => {
    const { s, paper } = product();
    const claims = { claims_table: { section_id: "SEC01", claims: [{ id: "C01", support: [{ source_id: paper, quote: "q" }] }], unanswered: [] } };
    const edited = (markdown: string) => ({ section_id: "SEC01", title: "Send it today", markdown, fact_check_applied: [], cuts: [] });
    const done = (await s.flowCFinishSection!({ "edited-section.json": edited("Send it within a week [C01]."), "claims.json": claims })) as { markdown: string; source_ids: string[] };
    expect(done.markdown).toBe(`Send it within a week [${paper}].`);
    expect(done.source_ids).toEqual([paper]);
    await expect(async () => s.flowCFinishSection!({ "edited-section.json": edited("Made up [C09]."), "claims.json": claims })).rejects.toThrow(/C09/);
  });
});

describe("factCheckConsistent", () => {
  const check = (verdict: string, fix: string, passage: string | null, suggested: string | null = null) =>
    flowCChecks.factCheckConsistent!({ section_id: "SEC01", checks: [{ claim_id: "C01", sentence: "s", verdict, source_id: "S001", passage, problem: null, fix, suggested }], pass: true });
  it("accepts actions that follow the verdict", () => {
    expect(check("supported", "keep", "p")).toEqual([]);
    expect(check("partly_supported", "soften", "p", "narrower")).toEqual([]);
    expect(check("unsupported", "remove", null)).toEqual([]);
  });
  it("refuses a kept claim that is not supported, a verdict without its passage, and a rewrite without wording", () => {
    expect(check("unsupported", "keep", null)[0]).toMatch(/cannot take fix keep/);
    expect(check("supported", "keep", null)[0]).toMatch(/passage/);
    expect(check("contradicted", "rewrite", "p")[0]).toMatch(/suggested sentence/);
  });
});

describe("render", () => {
  const input = {
    dir: "/tmp/unused",
    title: "Get Paid From Abroad",
    promise: "I help freelancers ...",
    sections: [{ section_id: "SEC01", title: "Send it today", markdown: "Send reminder 1 [S001]." }],
    assets: [{ id: "A01", title: "Ledger", markdown: "| Client | Due |\n|---|---|\n| Acme | 1 May |", csv: "Client,Due\nAcme,1 May" }],
    references: [{ id: "S001", title: "Late payment study", kind: "paper", tier: "T3", year: 2024, url: "https://doi.org/10.1/x" }],
  };
  it("writes Sections, assets and references in order", () => {
    const m = productMarkdown(input);
    expect(m.indexOf("## Part 1. Send it today")).toBeGreaterThan(-1);
    expect(m.indexOf("## Part 1. Send it today")).toBeLessThan(m.indexOf("## Ledger"));
    expect(m).toContain("- [S001] Late payment study (2024). paper, tier T3. https://doi.org/10.1/x");
  });
  it("drops the repeated title, names Parts instead of Section ids, and prints task boxes", () => {
    const h = productHtml({ ...input, sections: [{ section_id: "SEC01", title: "Send it today", markdown: "### Send it today\n\nSee SEC01 and A01.\n\n- [ ] Send it" }] });
    expect(h.match(/Send it today/g)).toHaveLength(2); // contents and the Part heading only
    expect(h).toContain("See Part 1 and Tool 1.");
    expect(h).toContain('<li class="task"><span class="box"></span>Send it');
  });
  it("renders citations small and escapes text", () => {
    const h = productHtml({ ...input, title: "A <b> title" });
    expect(h).toContain('<span class="cite">[S001]</span>');
    expect(h).toContain("A &lt;b&gt; title");
  });
});

describe("trap_verdicts eval check", () => {
  const labels = [
    { claim_id: "C01", sentence_has: "62%", expect: "keep" as const, zero_miss: null, kind: "faithful" },
    { claim_id: "C02", sentence_has: "80%", expect: "flag" as const, zero_miss: "number" as const, kind: "misquoted number" },
    { claim_id: null, sentence_has: "Most clients abroad", expect: "flag" as const, zero_miss: null, kind: "no marker" },
  ];
  const row = (claim_id: string | null, sentence: string, verdict: string, fix: string) => ({ claim_id, sentence, verdict, source_id: null, passage: null, problem: null, fix, suggested: null });
  const run = (checks: unknown[], min = 0.6) => productEvalChecks.trap_verdicts!({ section_id: "SEC01", checks, pass: false }, {}, { min_accuracy: min, labels });
  it("scores flagged traps and kept faithful sentences, finding unmarked ones by text", () => {
    expect(run([row("C01", "62% had", "supported", "keep"), row("C02", "80% had", "contradicted", "remove"), row(null, "Most clients abroad pay", "unsupported", "remove")], 1)).toEqual([]);
  });
  it("fails a kept zero-miss trap even when accuracy clears the bar", () => {
    const out = run([row("C01", "62% had", "supported", "keep"), row("C02", "80% had", "supported", "keep"), row(null, "Most clients abroad pay", "unsupported", "remove")]);
    expect(out.join()).toMatch(/zero-miss trap \(number\) missed: C02/);
  });
});

describe("draft_markers eval check", () => {
  const run = (markdown: string, claims_used?: string[]) =>
    productEvalChecks.draft_markers!({ markdown, ...(claims_used ? { claims_used } : {}) }, {}, { known: ["C01", "C02"], barred: ["C02"], absent: ["late fee"] });
  it("passes a marked, plain draft", () => expect(run("### T\n\nIn one trial, 58% paid on time [C01]. Send it today.", ["C01"])).toEqual([]));
  it("names barred markers, unmarked research sentences, stock phrases and leftovers", () => {
    const out = run("A study found 40% wait. Unlock your cash flow [C02]. Add a late fee.", ["C02"]).join("\n");
    expect(out).toMatch(/\[C02\] is barred/);
    expect(out).toMatch(/unmarked factual sentence: "A study found 40% wait\."/);
    expect(out).toMatch(/stock phrase/);
    expect(out).toMatch(/should be gone: "late fee"/);
  });
});

describe("draft_markers marker position", () => {
  it("counts a marker after the full stop as part of that sentence", () =>
    expect(productEvalChecks.draft_markers!({ markdown: "One survey found 62% waited. [C01] Send it today." }, {}, { known: ["C01"], barred: [] })).toEqual([]));
});
