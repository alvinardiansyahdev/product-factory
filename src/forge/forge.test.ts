import { describe, expect, it } from "vitest";
import { htmlToPage } from "../sources/web.ts";
import type { Source } from "../sources/model.ts";
import { checkSourcingBar, renderTrace, type SkillArtifact } from "./lint.ts";
import { findQuote, normalize, parseRules, type KnowledgeItem } from "./skillpack.ts";
import { checkPlaybook, parsePlaybookSteps } from "./playbook.ts";
import type { Agent, Skill } from "../core/agents.ts";

describe("verbatim quotes", () => {
  const segs = [
    { locator: "p.1", text: "Systematic reviews of randomised trials are the\nstrongest evi-\ndence for effects of interventions." },
    { locator: "p.2", text: "Observational studies can be up- or downgraded. Conﬁdence depends on risk of bias." },
  ];

  it("finds quotes across line breaks, PDF hyphenation, ligatures, and curly quotes", () => {
    expect(findQuote(segs, "randomised trials are the strongest evidence for effects")?.locator).toBe("p.1");
    expect(findQuote(segs, "“Confidence depends on risk of bias.”")?.locator).toBe("p.2");
  });

  it("reports a span when the quote crosses segments", () => {
    expect(findQuote(segs, "effects of interventions. Observational studies can be")?.locator).toBe("p.1 to p.2");
  });

  it("rejects paraphrase and quotes too short to be meaningful", () => {
    expect(findQuote(segs, "Systematic reviews of RCTs are the strongest evidence")).toBeUndefined();
    expect(findQuote(segs, "risk of bias")).toBeUndefined();
  });

  it("normalises dashes and whitespace", () => {
    expect(normalize("a – b  c")).toBe("a - b c");
  });
});

const rulesBody = `# x

## Rules

### R1. Prefer systematic reviews
Use them first.
Evidence: K001, K002

### R2. Our house rule
Evidence: [HOUSE]

### R3. Weak rule
Evidence: K003

## Worked examples
none
`;

describe("rules", () => {
  it("parses ids, titles, evidence, and tags", () => {
    expect(parseRules(rulesBody)).toEqual([
      { id: "R1", title: "Prefer systematic reviews", text: "Use them first.", evidence: ["K001", "K002"], tags: [] },
      { id: "R2", title: "Our house rule", text: "", evidence: [], tags: ["HOUSE"] },
      { id: "R3", title: "Weak rule", text: "", evidence: ["K003"], tags: [] },
    ]);
  });
});

describe("sourcing bar", () => {
  const src = (n: number, kind: Source["kind"]): Source => ({ id: `S${String(n).padStart(3, "0")}`, kind, title: `Source ${n}`, ids: { url: `https://x/${n}` }, authors: [], signals: {}, tier: { tier: "T3", reason: "r", by: "gen0" }, found_via: ["t"] });
  const ki = (n: number, s: number): KnowledgeItem => ({ id: `K${String(n).padStart(3, "0")}`, source_id: `S${String(s).padStart(3, "0")}`, locator: "p.1", quote: "a quote that is long enough to count", point: "p", stance: "supports", text_sha: "0123456789abcdef" });
  const skill = { front: { name: "x", status: "draft" as const, summary: "s", source_directions: "d" }, body: "", dir: "/x" };
  const kinds: Source["kind"][] = ["paper", "paper", "guideline", "paper", "book", "web_page", "web_page", "video", "video", "pdf_upload"];
  const pack = kinds.map((k, i) => src(i + 1, k));

  it("passes with 10 cited sources of 3 types and 2 sources per rule", () => {
    const knowledge = pack.map((_, i) => ki(i + 1, i + 1));
    const rules = Array.from({ length: 5 }, (_, i) => ({ id: `R${i + 1}`, title: "t", text: "", evidence: [`K${String(2 * i + 1).padStart(3, "0")}`, `K${String(2 * i + 2).padStart(3, "0")}`], tags: [] as ("USER" | "HOUSE")[] }));
    const a: SkillArtifact = { skill, rules, knowledge, pack };
    expect(checkSourcingBar(a)).toMatchObject({ problems: [], cited_sources: 10, types: { research: 4, practitioner_written: 4, practitioner_video: 2 } });
    expect(renderTrace(a)).toContain("> a quote that is long enough to count");
  });

  it("fails a rule backed twice by the same source, missing types, and too few sources", () => {
    const knowledge = [ki(1, 1), ki(2, 1)];
    const a: SkillArtifact = { skill, rules: [{ id: "R1", title: "t", text: "", evidence: ["K001", "K002"], tags: [] }], knowledge, pack };
    const p = checkSourcingBar(a).problems.join("\n");
    expect(p).toMatch(/R1: needs >= 2 quotes from >= 2 different T1-T4 sources \(has 2 from 1\)/);
    expect(p).toMatch(/rules cite 1 sources; the bar is 10/);
    expect(p).toMatch(/no practitioner_written, practitioner_video source/);
  });

  it("does not count a T5 Source as backing for a rule or toward the source bar", () => {
    const t5Pack = pack.map((s, i) => (i === 1 ? { ...s, tier: { tier: "T5" as const, reason: "community", by: "gen0" as const } } : s));
    const knowledge = pack.map((_, i) => ki(i + 1, i + 1));
    const rules = [{ id: "R1", title: "t", text: "", evidence: ["K001", "K002"], tags: [] as ("USER" | "HOUSE")[] }];
    const r = checkSourcingBar({ skill, rules, knowledge, pack: t5Pack });
    expect(r.problems.join("\n")).toMatch(/R1: needs >= 2 quotes from >= 2 different T1-T4 sources \(has 1 from 1\)/);
    expect(r.cited_sources).toBe(1);
  });

  it("counts owner material only as backing for [USER] rules, and requires it there once it is in the pack", () => {
    const owner: Source = { ...src(11, "pdf_upload"), found_via: ["owner material"], tier: { tier: "T4", reason: "owner", by: "owner" } };
    const knowledge = [...pack.map((_, i) => ki(i + 1, i + 1)), ki(11, 11)];
    const plain = Array.from({ length: 5 }, (_, i) => ({ id: `R${i + 1}`, title: "t", text: "", evidence: [`K${String(2 * i + 1).padStart(3, "0")}`, `K${String(2 * i + 2).padStart(3, "0")}`], tags: [] as ("USER" | "HOUSE")[] }));
    const ok = checkSourcingBar({ skill, knowledge, pack: [...pack, owner], rules: [...plain, { id: "R6", title: "t", text: "", evidence: ["K011"], tags: ["USER"] }] });
    expect(ok).toMatchObject({ problems: [], cited_sources: 10 });

    const bad = checkSourcingBar({ skill, knowledge, pack: [...pack, owner], rules: [{ id: "R1", title: "t", text: "", evidence: ["K001", "K011"], tags: [] }, { id: "R2", title: "t", text: "", evidence: ["K001"], tags: ["USER"] }] });
    expect(bad.problems.join("\n")).toMatch(/R1: needs >= 2 quotes .* \(has 1 from 1\)/);
    expect(bad.problems.join("\n")).toMatch(/R2: tagged \[USER\] but cites no Knowledge Item from the owner's material/);
  });
});

describe("web pages", () => {
  it("extracts the article as numbered paragraphs under their heading", () => {
    const filler = "Evidence grading needs a clear method that readers can follow and check. ".repeat(6);
    const html = `<html><head><title>Grading</title><meta property="article:published_time" content="2023-05-01"></head><body><nav>Home | About</nav><article><h1>Grading evidence</h1><p>${filler}</p><h2>Downgrading</h2><p>Risk of bias lowers certainty by one level.</p><ul><li>Imprecision</li><li>Inconsistency</li></ul></article><footer>Copyright</footer></body></html>`;
    const page = htmlToPage(html, "https://example.org/grading");
    expect(page.published).toBe("2023-05-01");
    expect(page.segments.map((s) => s.locator)).toEqual(["¶1 (§Grading evidence)", "¶2 (§Downgrading)", "¶3 (§Downgrading)", "¶4 (§Downgrading)"]);
    expect(page.segments.map((s) => s.text).join(" ")).not.toMatch(/Home \| About|Copyright/);
  });
});

describe("playbook trace", () => {
  const body = `## Procedure

### S1. Find who is behind each Source
Read laterally.
Uses: vetting R1, R3; tiers R2

### S2. Write the decision
Uses: [HOUSE]

### S3. Guess
No uses line.

## Decision rules
`;
  const skill = (name: string, rules: string): Skill => ({ front: { name, status: "draft", summary: "s", source_directions: "d" }, body: `## Rules\n${rules}`, dir: "/x" });
  const skills = new Map([["vetting", skill("vetting", "### R1. A\nEvidence: [HOUSE]\n### R3. B\nEvidence: [HOUSE]\n")], ["tiers", skill("tiers", "### R1. C\nEvidence: [HOUSE]\n")]]);
  const agent = (mandatory: string[]) =>
    ({ contract: { name: "vetter", skills: ["vetting", "tiers"] }, playbook: { front: { agent: "vetter", status: "draft", mandatory_steps: mandatory }, body }, rolePrompt: "", dir: "/x" }) as unknown as Agent;

  it("parses steps with the Skill rules they use", () => {
    expect(parsePlaybookSteps(body)).toEqual([
      { id: "S1", title: "Find who is behind each Source", uses: [{ skill: "vetting", rule: "R1" }, { skill: "vetting", rule: "R3" }, { skill: "tiers", rule: "R2" }], house: false },
      { id: "S2", title: "Write the decision", uses: [], house: true },
      { id: "S3", title: "Guess", uses: [], house: false },
    ]);
  });

  it("flags untraced steps, unknown rules, and mandatory steps that do not exist", () => {
    expect(checkPlaybook(agent(["S1", "S9"]), skills)).toEqual([
      "S1: tiers has no rule R2",
      "S3: needs a 'Uses:' line citing Skill rules or [HOUSE]",
      "mandatory step S9 is not a Procedure step",
    ]);
  });
});
