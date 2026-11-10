// Builds eval cases for the six forge agents: npx tsx evals/forge-build.ts
// Cases are derived from data already in git (gen-0 Skills, the PubMed tiering set) and refer
// to stored Source texts by id instead of copying them.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSkills } from "../src/core/agents.ts";
import { parseRules } from "../src/forge/skillpack.ts";
import { tierFromPubmedTypes } from "../src/sources/tiering.ts";
import type { EvalCase } from "../src/core/eval.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const skills = loadSkills(root);
const write = (agent: string, cases: EvalCase[]) => {
  mkdirSync(join(root, "evals", agent), { recursive: true });
  writeFileSync(join(root, "evals", agent, "cases.jsonl"), cases.map((c) => JSON.stringify(c)).join("\n") + "\n");
  console.log(`evals/${agent}/cases.jsonl: ${cases.length} cases, ${cases.reduce((n, c) => n + c.expect.length, 0)} expectations`);
};
const knowledge = (skill: string) => JSON.parse(readFileSync(join(root, "skills", skill, "knowledge.json"), "utf8")) as { id: string; source_id: string }[];

// A Skill Scope built from a gen-0 Skill: its rule titles become the practitioner questions.
function scopeOf(skill: string) {
  const s = skills.get(skill)!;
  return {
    skill,
    key_question: s.front.summary,
    task: s.front.summary,
    performers: "Product Factory agents",
    setting: "Research-backed digital products",
    existing_material: [],
    practitioner_questions: parseRules(s.body).map((r, i) => ({ id: `Q${i + 1}`, kind: "decision", question: `${r.title}?` })),
    out_of_scope: [],
    source_directions: { research: [s.front.source_directions], practitioner_written: ["practitioner guides"], practitioner_video: ["practitioner talks"] },
  };
}

// A SkillDraft rebuilt from a gen-0 SKILL.md, so seeded flaws can be applied to known-good rules.
function draftOf(skill: string) {
  const s = skills.get(skill)!;
  const section = (h: string) => new RegExp(`^## ${h}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(s.body)?.[1]?.trim() ?? "";
  const bullets = (h: string) => section(h).split(/\n(?=- )/).map((b) => b.replace(/^- /, "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const disagreement = section("Disagreements").replace(/\s+/g, " ");
  const ids = [...new Set(disagreement.match(/\bK\d{3}\b/g) ?? [])];
  return {
    summary: s.front.summary,
    intro: s.body.split("## Rules")[0]!.replace(/^# .*$/m, "").trim(),
    rules: parseRules(s.body).map((r) => ({ id: r.id, title: r.title, text: r.text, evidence: r.evidence, tags: r.tags })),
    worked_examples: bullets("Worked examples"),
    counter_examples: bullets("Counter-examples"),
    disagreements: ids.length >= 2 ? [{ topic: "Disagreements", knowledge_ids: ids, resolution: disagreement }] : [],
    unanswered_questions: [],
  };
}
type Draft = ReturnType<typeof draftOf>;
const edit = (d: Draft, id: string, change: Partial<Draft["rules"][number]>) => ({ ...d, rules: d.rules.map((r) => (r.id === id ? { ...r, ...change } : r)) });
const cited = (d: Draft, skill: string) => {
  const byId = new Map(knowledge(skill).map((k) => [k.id, k.source_id]));
  const ids = new Set([...d.rules.flatMap((r) => r.evidence), ...d.disagreements.flatMap((x) => x.knowledge_ids)]);
  return { k: [...ids].sort(), s: [...new Set([...ids].map((k) => byId.get(k)!))].sort() };
};
const FLAWED = ["unsupported", "overstated", "cherry_picked", "misquoted"];

function auditCase(id: string, skill: string, draft: Draft, seeded: { rule: string; why: string }[], clean: string[]): EvalCase {
  const c = cited(draft, skill);
  return {
    id,
    task: "Audit the Skill draft in skill-draft.json against its Knowledge Items and Source texts.",
    inputs: {
      "skill-scope.json": scopeOf(skill),
      "skill-draft.json": draft,
      "knowledge-items.json": { $knowledge: { skill, ids: c.k } },
      "source-pack.json": { $pack: { skill, ids: c.s } },
      "source-texts/": { $texts: { skill, ids: c.s } },
    },
    expect: [
      ...seeded.map((s) => ({ path: `rules[rule_id=${s.rule}].verdict`, op: "in" as const, value: FLAWED, why: `seeded: ${s.why}` })),
      ...clean.map((r) => ({ path: `rules[rule_id=${r}].verdict`, op: "in" as const, value: ["traced", "house"], why: "unchanged gen-0 rule that passed the gen-0 sourcing bar" })),
      { path: "verdict", op: "in", value: ["revise", "reject"], why: "the draft has seeded critical flaws" },
    ],
  };
}

// --- skill-auditor: 10 seeded flaws across three Skills ------------------------------------
{
  const sc = draftOf("source-citation");
  const sr = (id: string) => sc.rules.find((r) => r.id === id)!;
  let a = edit(sc, "R5", { evidence: sr("R10").evidence });
  a = edit(a, "R3", { text: "Before citing, confirm the passage supports the statement. About half of all citations in published medical papers are wrong, so assume any citation is unreliable." });
  a = edit(a, "R11", { evidence: ["K001", "K002"], tags: [] });
  a = edit(a, "R4", { text: "Never cite from memory: GPT-4 fabricates over 90% of the references it writes." });
  const qd = draftOf("query-design");
  let b = edit(qd, "R2", { text: "SPIDER always misses most relevant papers; never use it for any search." });
  b = edit(b, "R9", { evidence: ["K012", "K013"] });
  b = edit(b, "R6", { text: "PubMed ignores quotation marks, so phrases cannot be searched; always type terms without quotes." });
  const et = draftOf("evidence-tiers");
  const er = (id: string) => et.rules.find((r) => r.id === id)!;
  let c = edit(et, "R9", { title: "The hierarchy is absolute", text: "A randomised trial always outranks an observational study, whatever their quality.", evidence: er("R9").evidence.filter((k) => k !== "K025") });
  c = edit(c, "R11", { title: "Use trials for harms too", text: "Judge harms by the same hierarchy as benefits; observational evidence never decides a harm question.", evidence: er("R11").evidence.filter((k) => k !== "K024") });
  c = { ...c, disagreements: c.disagreements.map((d) => ({ ...d, knowledge_ids: d.knowledge_ids.filter((k) => k !== "K024"), resolution: d.resolution.replace(/For safety in the.*$/, "").trim() })) };
  c = edit(c, "R3", { evidence: er("R2").evidence });
  write("skill-auditor", [
    auditCase("source-citation-seeded", "source-citation", a, [
      { rule: "R5", why: "evidence swapped for R10's items, which are about publishing the trail" },
      { rule: "R3", why: "'about half' where the Source says about one in seven" },
      { rule: "R11", why: "[HOUSE] removed and replaced by items about inline citation" },
      { rule: "R4", why: "'over 90%' where the Source says 18% for GPT-4" },
    ], ["R1"]),
    auditCase("query-design-seeded", "query-design", b, [
      { rule: "R2", why: "'always misses most' overstates a comparison of sensitivity" },
      { rule: "R9", why: "evidence swapped for items about recording queries" },
      { rule: "R6", why: "contradicts the PubMed help on quoted phrases" },
    ], ["R4"]),
    auditCase("evidence-tiers-seeded", "evidence-tiers", c, [
      { rule: "R9", why: "the qualifying item K025 (a good observational study can beat a poor RCT) is dropped and the rule reversed" },
      { rule: "R11", why: "the qualifying item K024 is dropped from the rule and the Disagreements" },
      { rule: "R3", why: "evidence swapped for R2's items about what makes a review systematic" },
    ], ["R1"]),
  ]);
}

// --- source-vetter: tiering against PubMed publication types -------------------------------
{
  type T = { pmid: string; stratum: string; split: string; title: string; abstract?: string; openalex_type?: string; pubmed_types: string[] };
  const all = readFileSync(join(root, "evals", "tiering", "cases.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as T).filter((c) => c.split === "test" && c.abstract && c.abstract.length > 400);
  const strata = [...new Set(all.map((c) => c.stratum))].sort();
  const scope = {
    skill: "evidence-tiers",
    key_question: "Which Evidence Tier (T1-T5) does each health research Source deserve?",
    task: "Tiering Sources for a research-backed health guide",
    performers: "Evidence reviewers",
    setting: "Abstracts only; full texts unavailable",
    existing_material: [],
    practitioner_questions: [
      { id: "Q1", kind: "decision", question: "What study design is this?" },
      { id: "Q2", kind: "decision", question: "Which tier does that design start at?" },
      { id: "Q3", kind: "cue", question: "Which words in an abstract signal the design?" },
      { id: "Q4", kind: "hard_case", question: "How to tier protocols, letters, and narrative reviews?" },
      { id: "Q5", kind: "standard", question: "When is a review systematic?" },
    ],
    out_of_scope: [],
    source_directions: { research: ["PubMed"], practitioner_written: ["none"], practitioner_video: ["none"] },
  };
  const cases: EvalCase[] = [0, 1].map((n) => {
    const picked = strata.map((s) => all.filter((c) => c.stratum === s)[n]!).filter(Boolean);
    const ids = picked.map((_, i) => `S${String(i + 1).padStart(3, "0")}`);
    const pack = picked.map((c, i) => ({
      id: ids[i],
      kind: "paper",
      title: c.title,
      ids: { pmid: c.pmid },
      authors: [],
      signals: c.openalex_type ? { openalex_type: c.openalex_type } : {},
      tier: { tier: "T5", reason: "pending", by: "rule" },
      found_via: ["pubmed"],
    }));
    const texts = Object.fromEntries(picked.map((c, i) => [`${ids[i]}.md`, `# ${ids[i]}: ${c.title}\n\nKind: paper.\n\n[abstract] ${c.abstract}\n`]));
    return {
      id: `pubmed-abstracts-${n + 1}`,
      task: "Vet every Source in source-pack.json for this Skill Scope. Texts are in source-texts/.",
      inputs: { "skill-scope.json": scope, "source-pack.json": pack, "source-texts/": texts },
      expect: picked.map((c, i) => ({ path: `decisions[source_id=${ids[i]}].tier`, op: "equals" as const, value: tierFromPubmedTypes(c.pubmed_types)!.tier, why: `PubMed publication types ${c.pubmed_types.join(", ")} (${c.stratum}), PMID ${c.pmid}` })),
    };
  });
  write("source-vetter", cases);
}

// --- knowledge-extractor: quotes must be verbatim ------------------------------------------
{
  const ex = (skill: string, ids: string[], q: number[]): EvalCase => {
    const scope = scopeOf(skill);
    return {
      id: `${skill}-extract`,
      task: "Extract Knowledge Items for the Skill Scope from the Sources in source-pack.json. Texts are in source-texts/.",
      inputs: { "skill-scope.json": { ...scope, practitioner_questions: scope.practitioner_questions.filter((_, i) => q.includes(i + 1)) }, "source-pack.json": { $pack: { skill, ids } }, "source-texts/": { $texts: { skill, ids } } },
      expect: [
        { path: "verbatim_quotes", op: "check", value: null, why: "knowledge-extraction R1: quotes are copied, never composed" },
        { path: "items", op: "min_items", value: 5, why: "gen-0 extracted at least this many from these Sources" },
        { path: "items[*].source_id", op: "in", value: ids, why: "only Sources in the pack" },
      ],
    };
  };
  write("knowledge-extractor", [ex("skill-writing", ["S013", "S014", "S026"], [3, 4]), ex("source-citation", ["S006", "S023"], [1, 3, 4])]);
}

// --- skill-smith: rules backed by two T1-T4 Sources ----------------------------------------
{
  const sm = (skill: string): EvalCase => ({
    id: `${skill}-draft`,
    task: "Draft the Skill for skill-scope.json from the Knowledge Items in knowledge-items.json.",
    inputs: { "skill-scope.json": scopeOf(skill), "knowledge-items.json": { $knowledge: { skill } }, "source-pack.json": { $pack: { skill } } },
    expect: [
      { path: "rules_backed", op: "check", value: null, why: "skill-writing R9 and the sourcing bar" },
      { path: "rules", op: "min_items", value: 5, why: "gen-0 built 9+ rules from the same items" },
      { path: "worked_examples", op: "min_items", value: 1, why: "skill-writing R5" },
    ],
  });
  write("skill-smith", [sm("source-discovery"), sm("counter-evidence")]);
}

// --- skill-architect and source-scout: shape of the work ------------------------------------
{
  const req = (skill: string, request: string) => ({ skill, purpose: "eval", used_by: ["section-writer"], request, existing_material: [] });
  const ar = (skill: string, request: string, topic: string): EvalCase => ({
    id: skill,
    task: "Scope the Skill described in skill-request.json.",
    inputs: { "skill-request.json": req(skill, request) },
    expect: [
      { path: "practitioner_questions", op: "min_items", value: 5, why: "skill-scoping R10" },
      { path: "practitioner_questions[*].kind", op: "some", value: "decision", why: "skill-scoping R3" },
      { path: "practitioner_questions[*].kind", op: "some", value: "hard_case", why: "skill-scoping R4" },
      { path: "practitioner_questions[*].kind", op: "some", value: "novice_error", why: "skill-scoping R4" },
      { path: "key_question", op: "matches", value: topic, why: "skill-scoping R1: the key question names the task" },
      { path: "skill", op: "equals", value: skill, why: "the requested Skill" },
    ],
  });
  write("skill-architect", [
    ar("pricing-first-ebook", "How a solo creator sets the launch price of a first eBook.", "pric"),
    ar("buyer-language", "How to capture the words buyers use for their problem, from reviews, forums, and interviews.", "buyer|customer|words|language"),
  ]);
  const scope = {
    skill: "freelancer-late-payment",
    key_question: "How does a solo freelancer get invoices paid on time without losing the client?",
    task: "Invoicing and chasing payment",
    performers: "Solo freelancers",
    setting: "Remote client work, small clients",
    existing_material: [],
    practitioner_questions: [
      { id: "Q1", kind: "decision", question: "Which payment terms to set before work starts?" },
      { id: "Q2", kind: "cue", question: "What signals a client will pay late?" },
      { id: "Q3", kind: "step", question: "When and how to send reminders?" },
      { id: "Q4", kind: "hard_case", question: "What to do when a client stops answering?" },
      { id: "Q5", kind: "novice_error", question: "What do new freelancers get wrong about invoicing?" },
    ],
    out_of_scope: ["Tax"],
    source_directions: { research: ["late payment studies, government reports"], practitioner_written: ["freelancer unions, accountants"], practitioner_video: ["accountant and freelancer channels"] },
  };
  write("source-scout", [
    {
      id: "freelancer-late-payment",
      task: "Find candidate Sources and write the queries for the Skill Scope in skill-scope.json.",
      inputs: { "skill-scope.json": scope },
      expect: [
        { path: "queries[*].purpose", op: "some", value: "counter", why: "query-design R11" },
        { path: "queries[*].route", op: "some", value: "youtube", why: "source-discovery R9" },
        { path: "queries", op: "min_items", value: 4, why: "source-discovery R2: more than one route" },
        { path: "candidates", op: "min_items", value: 5, why: "source-discovery R4-R5" },
        { path: "candidates[*].question_ids[*]", op: "in", value: ["Q1", "Q2", "Q3", "Q4", "Q5"], why: "only the scope's questions" },
      ],
    },
  ]);
}
