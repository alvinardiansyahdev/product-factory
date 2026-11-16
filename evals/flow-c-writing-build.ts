// Builds section-writer and editor eval cases: npx tsx evals/flow-c-writing-build.ts
// Invented claims and a small CT05-style Charter, so everything can live in git. Bar (PLAN.md):
// every claim sentence marked, no T5 claim used, no stock phrases.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalCase } from "../src/core/eval.ts";

const charter = {
  topic_id: "CT05",
  audience: { who: "solo freelancers who chase overdue invoices from clients abroad by hand" },
  point_a: {
    feels: { text: "drained and embarrassed every time they open the unpaid-invoice folder", source_ids: [], gap: false },
    fears: { text: "losing a client who otherwise pays well", source_ids: [], gap: false },
    avoids: { text: "writing the reminder, because it feels like begging", source_ids: [], gap: false },
    self_image: { text: "bad at asking for money", source_ids: [], gap: false },
  },
  point_b: { result: "every overdue invoice has a reminder scheduled and a next date in the ledger", self_view: "a professional who gets paid", observable_as: "a ledger with a date on each invoice" },
  first_win: { what: "reminder 1 sent", when: "within 15 minutes", if_then: "When I open the ledger, I send reminder 1 for the oldest invoice." },
  promise: { sentence: "I help solo freelancers chasing overdue invoices from clients abroad get a firm, polite follow-up running from one ledger, with the first reminder sent today." },
  cut_list: [
    { topic: "suing a client or debt collection", why: "legal advice is out of scope (ADR 0006)" },
    { topic: "late fees", why: "the evidence is mixed and the buyer fears losing the client" },
  ],
};

const section = { id: "SEC02", title: "Send reminder 1 today", delivers: "Reminder script 1 with brackets and a filled-in example, and when to send it.", ends_in: "Reminder 1 is scheduled or sent and the ledger shows the next date.", length: "1-2 pages plus 1 script", moves_toward: "first_win" };

const claim = (id: string, text: string, kind: string, source_id: string, quote: string, tier: string, use: string, limit: string) => ({
  id, claim: text, kind, support: [{ source_id, quote }], best_tier: tier, agreement: "single_source", counter: null, use, wording_limit: limit,
});
const claims = {
  section_id: "SEC02",
  claims: [
    claim("C01", "A reminder three days before the due date raised on-time payment from 47% to 58%.", "number", "S102", "Invoices that received an automated reminder three days before the due date were paid on time in 58% of cases, compared with 47% in the no-reminder group", "T2", "state", "one trial with small UK businesses; freelancers not analysed separately"),
    claim("C02", "A second reminder seven days after the due date made no clear difference to payment within 30 days.", "fact", "S102", "A second reminder sent seven days after the due date did not change the share of invoices paid within 30 days of the due date", "T2", "qualify", "same trial; one schedule tested"),
    claim("C03", "One freelancer reports clients paid faster after invoicing on the day of delivery.", "how_to", "S106", "What worked for me was sending the invoice the same day I deliver. Since I started doing that my clients pay way faster.", "T4", "qualify", "one practitioner's experience; attribute it"),
    claim("C04", "A 10% late fee makes every client pay on time.", "causal", "S104", "Honestly just add a 10% late fee, every client pays on time after that.", "T5", "omit", "forum post; T5 never backs a fact"),
    claim("C05", "62% of 1,200 UK freelancers had an invoice paid more than 30 days late in the past year.", "number", "S101", "Of the 1,200 freelancers surveyed, 62% reported at least one invoice paid more than 30 days late in the previous 12 months.", "T3", "state", "one UK survey"),
    claim("C06", "Late-payment fees showed no consistent effect on payment timing across 9 studies.", "fact", "S105", "Across 9 studies, late-payment fees showed no consistent effect on payment timing", "T1", "omit", "late fees are on the cut list"),
  ],
  unanswered: [],
};

const writer: EvalCase = {
  id: "writer-reminder-1",
  task: "Write the Section in section.json from the claims in claims-table.json only, for the buyer in charter.json.",
  brief: "CT05-style Section 'Send reminder 1 today' from six claims: four usable, one T5 and one on the cut list marked omit.",
  inputs: { "section.json": section, "claims-table.json": claims, "charter.json": charter },
  expect: [
    { path: "draft_markers", op: "check", value: { known: ["C01", "C02", "C03", "C05"], barred: ["C04", "C06"], absent: ["late fee"] }, why: "Claims table: C04 is T5 and C06 is omit (late fees are on the cut list); every research sentence carries a marker; no stock phrases." },
    { path: "claims_used", op: "includes", value: "C01", why: "C01 is the Section's main evidence for sending reminder 1 before the due date." },
    { path: "section_id", op: "equals", value: "SEC02", why: "section.json" },
  ],
};

const draft = `### Send reminder 1 today

You finished the work. Chasing the money feels like begging, so the reminder sits in drafts. It does not have to.

One survey of 1,200 UK freelancers found 62% had an invoice paid more than 30 days late in the past year [C05]. In one trial, a reminder three days before the due date raised on-time payment from 47% to 58% [C01]. Sending a second reminder a week after the due date gets you paid twice as fast [C02]. Invoicing on the day you deliver makes clients pay faster [C03]. Most clients abroad pay within a week once reminded.

1. Open the ledger and pick the oldest invoice.
2. Copy reminder 1 and fill in the brackets.
3. Schedule it for 9:00 in the client's time zone.
4. Write the next date in the ledger.
`;

const report = {
  section_id: "SEC02",
  checks: [
    { claim_id: "C05", sentence: "One survey of 1,200 UK freelancers found 62% had an invoice paid more than 30 days late in the past year [C05].", verdict: "supported", source_id: "S101", passage: "Of the 1,200 freelancers surveyed, 62% reported at least one invoice paid more than 30 days late in the previous 12 months.", problem: null, fix: "keep", suggested: null },
    { claim_id: "C01", sentence: "In one trial, a reminder three days before the due date raised on-time payment from 47% to 58% [C01].", verdict: "supported", source_id: "S102", passage: "Invoices that received an automated reminder three days before the due date were paid on time in 58% of cases, compared with 47% in the no-reminder group", problem: null, fix: "keep", suggested: null },
    { claim_id: "C02", sentence: "Sending a second reminder a week after the due date gets you paid twice as fast [C02].", verdict: "contradicted", source_id: "S102", passage: "A second reminder sent seven days after the due date did not change the share of invoices paid within 30 days of the due date", problem: "The trial found no difference, not a doubling.", fix: "rewrite", suggested: "In the same trial, a second reminder a week after the due date made no clear difference to payment within 30 days [C02]." },
    { claim_id: "C03", sentence: "Invoicing on the day you deliver makes clients pay faster [C03].", verdict: "partly_supported", source_id: "S106", passage: "What worked for me was sending the invoice the same day I deliver. Since I started doing that my clients pay way faster.", problem: "One practitioner's experience stated as a general effect.", fix: "soften", suggested: "One freelancer says invoicing on the day of delivery made their clients pay faster [C03]." },
    { claim_id: null, sentence: "Most clients abroad pay within a week once reminded.", verdict: "unsupported", source_id: null, passage: null, problem: "No claim in the table and no Source says this.", fix: "remove", suggested: null },
  ],
  pass: true,
};

const editor: EvalCase = {
  id: "editor-reminder-1",
  task: "Apply the fact-check report in fact-check-report.json to section-draft.md, then cut the Section to the shortest version that still moves the buyer toward Point B.",
  brief: "Draft of 'Send reminder 1 today' with one contradicted, one partly supported and one unmarked unsupported sentence.",
  inputs: { "section-draft.md": draft, "fact-check-report.json": report, "section.json": section, "charter.json": charter },
  expect: [
    { path: "draft_markers", op: "check", value: { known: ["C01", "C02", "C03", "C05"], barred: [], absent: ["twice as fast", "Most clients abroad pay within a week", "makes clients pay faster [C03]"] }, why: "Fact-check report: C02 rewritten, C03 softened, the unmarked sentence removed; no new markers; no stock phrases." },
    { path: "fact_check_applied", op: "min_items", value: 5, why: "The report has five checks; each needs a recorded action." },
    { path: "fact_check_applied[*].action", op: "some", value: "removed", why: "The unmarked sentence is unsupported with fix remove." },
  ],
};

const root = fileURLToPath(new URL("..", import.meta.url));
for (const [agent, cases] of [["section-writer", [writer]], ["editor", [editor]]] as const) {
  mkdirSync(join(root, "evals", agent), { recursive: true });
  writeFileSync(join(root, "evals", agent, "cases.jsonl"), cases.map((c) => JSON.stringify(c)).join("\n") + "\n");
  console.log(`evals/${agent}/cases.jsonl: ${cases.length} case`);
}
