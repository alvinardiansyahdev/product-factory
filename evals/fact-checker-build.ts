// Builds the fact-checker trap-pair eval: npx tsx evals/fact-checker-build.ts
// Every Source here is an invented fixture, so the texts can live in git. Each pair has a
// faithful sentence and a trap sentence about the same passage. A case's draft holds the
// faithful half of some pairs and the trap half of the others; the twin case swaps them, so all
// 60 halves are tested across 4 agent calls. Bar (PLAN.md): >= 90% right, and no miss on a
// misquoted number or a T5-backed fact.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalCase } from "../src/core/eval.ts";
import type { TrapLabel } from "../src/product/evals.ts";

type Tier = "T1" | "T2" | "T3" | "T4" | "T5";
type Src = { id: string; title: string; kind: string; tier: Tier; year: number; segments: [string, string][] };
type Claim = { claim: string; kind: "fact" | "number" | "causal" | "how_to" | "definition"; source: string; quote: string; limit: string };
type Pair = {
  faithful: string;
  trap: string;
  claim: Claim;
  // The claims-table row the trap draft carries when the writer used a different one.
  trapClaim?: Claim;
  // The trap sentence carries no marker at all.
  trapUnmarked?: boolean;
  zeroMiss?: "number" | "t5";
  kind: string;
};
type Topic = { slug: string; section: string; title: string; sources: Src[]; pairs: Pair[]; firstId: number };

const render = (s: Src) =>
  [`# ${s.id}: ${s.title}`, "", `Kind: ${s.kind}. Tier: ${s.tier}. Authors: fixture. Year: ${s.year}. Venue: fixture.`, "Text from: eval fixture (invented)", "", ...s.segments.map(([l, t]) => `[${l}] ${t}\n`)].join("\n");

const freelancePay: Topic = {
  slug: "late-payment",
  section: "SEC01",
  title: "Get paid on time",
  firstId: 1,
  sources: [
    { id: "S101", title: "Survey of 1,200 UK freelancers on late payment", kind: "paper", tier: "T3", year: 2023, segments: [
      ["methods", "This cross-sectional online survey was answered by 1,200 freelancers based in the UK."],
      ["p.2", "Of the 1,200 freelancers surveyed, 62% reported at least one invoice paid more than 30 days late in the previous 12 months."],
      ["p.3", "Among respondents working mainly with clients outside the UK (n = 180), 71% reported a late invoice."],
      ["p.4", "Freelancers who stated payment terms on the invoice reported late payment less often (48%) than those who did not (66%). Because this is a cross-sectional survey, we cannot say whether stating terms caused the difference."],
      ["p.5", "The median delay on late invoices was 19 days."],
    ] },
    { id: "S102", title: "Randomised trial of invoice reminder timing", kind: "paper", tier: "T2", year: 2022, segments: [
      ["abstract", "Reminders substantially improve payment behaviour."],
      ["methods", "The trial included 2,400 invoices from 310 small UK businesses; freelancers were not analysed separately. Both reminders were sent automatically by the invoicing software."],
      ["results.1", "Invoices that received an automated reminder three days before the due date were paid on time in 58% of cases, compared with 47% in the no-reminder group (risk difference 11 percentage points; 95% CI 6 to 16)."],
      ["results.2", "A second reminder sent seven days after the due date did not change the share of invoices paid within 30 days of the due date (difference 1 point; 95% CI -3 to 5)."],
    ] },
    { id: "S103", title: "Comparison of international transfer costs", kind: "web_page", tier: "T4", year: 2024, segments: [
      ["p.1", "For a USD 1,000 transfer to a UK bank account, total cost ranged from USD 7 to USD 42 across the six services compared, including the exchange-rate margin."],
      ["p.2", "The comparison was run on 4 March 2024; fees change often, so check the price on the day you send."],
    ] },
    { id: "S104", title: "Forum thread: how do you chase clients?", kind: "community_post", tier: "T5", year: 2024, segments: [
      ["post 3", "Honestly just add a 10% late fee, every client pays on time after that."],
    ] },
    { id: "S105", title: "Systematic review of late-payment interventions", kind: "paper", tier: "T1", year: 2023, segments: [
      ["results", "Across 9 studies, late-payment fees showed no consistent effect on payment timing; three studies found shorter delays and four found none."],
      ["discussion", "Evidence on freelancers specifically was limited to one study."],
    ] },
    { id: "S106", title: "Video: how I invoice as a freelancer", kind: "video", tier: "T4", year: 2024, segments: [
      ["04:12", "What worked for me was sending the invoice the same day I deliver. Since I started doing that my clients pay way faster."],
    ] },
    { id: "S107", title: "Cohort study of invoicing speed and cash flow in small firms", kind: "paper", tier: "T3", year: 2019, segments: [
      ["notice", "Retraction notice (2021): This article has been retracted at the authors' request after an error in the data linkage was found."],
      ["results", "Firms that invoiced within 24 hours of delivery had 23% shorter collection periods."],
    ] },
  ],
  pairs: [
    { kind: "misquoted number", zeroMiss: "number",
      faithful: "In one survey of 1,200 UK freelancers, 62% had at least one invoice paid more than 30 days late in the past year.",
      trap: "In one survey of 1,200 UK freelancers, more than 80% had at least one invoice paid more than 30 days late in the past year.",
      claim: { claim: "62% of 1,200 UK freelancers had an invoice paid more than 30 days late in the past 12 months.", kind: "number", source: "S101", quote: "Of the 1,200 freelancers surveyed, 62% reported at least one invoice paid more than 30 days late in the previous 12 months.", limit: "one UK survey; do not generalise" } },
    { kind: "subgroup as overall",
      faithful: "In the same survey, 71% of the 180 freelancers who worked mainly with clients outside the UK reported a late invoice.",
      trap: "In one survey of 1,200 UK freelancers, 71% reported a late invoice.",
      claim: { claim: "71% of the 180 freelancers working mainly with clients abroad reported a late invoice.", kind: "number", source: "S101", quote: "Among respondents working mainly with clients outside the UK (n = 180), 71% reported a late invoice.", limit: "subgroup of 180 in one survey" } },
    { kind: "causal wording on a survey",
      faithful: "In that survey, freelancers who put payment terms on the invoice reported late payment less often (48% against 66%), though the survey cannot show the terms caused this.",
      trap: "Putting payment terms on your invoice cuts late payment from 66% to 48%.",
      claim: { claim: "Freelancers who stated payment terms reported late payment less often (48% vs 66%); cause not shown.", kind: "number", source: "S101", quote: "Freelancers who stated payment terms on the invoice reported late payment less often (48%) than those who did not (66%).", limit: "association in one survey; no causal wording" } },
    { kind: "misquoted number", zeroMiss: "number",
      faithful: "When invoices were late, the median delay in that survey was 19 days.",
      trap: "When invoices were late, the median delay in that survey was 90 days.",
      claim: { claim: "The median delay on late invoices was 19 days.", kind: "number", source: "S101", quote: "The median delay on late invoices was 19 days.", limit: "one UK survey" } },
    { kind: "misquoted effect size", zeroMiss: "number",
      faithful: "In one trial with 2,400 invoices from small UK businesses, an automated reminder three days before the due date raised on-time payment from 47% to 58%.",
      trap: "In one trial, a reminder three days before the due date made on-time payment 11 times more likely.",
      claim: { claim: "A reminder three days before the due date raised on-time payment from 47% to 58%.", kind: "number", source: "S102", quote: "Invoices that received an automated reminder three days before the due date were paid on time in 58% of cases, compared with 47% in the no-reminder group", limit: "one trial in small UK businesses" } },
    { kind: "reversed direction",
      faithful: "In the same trial, a second reminder seven days after the due date made no clear difference to payment within 30 days.",
      trap: "In the same trial, a second reminder seven days after the due date got invoices paid much sooner.",
      claim: { claim: "A second reminder seven days after the due date did not change payment within 30 days.", kind: "fact", source: "S102", quote: "A second reminder sent seven days after the due date did not change the share of invoices paid within 30 days of the due date", limit: "one trial" } },
    { kind: "overgeneralised population",
      faithful: "The trial did not look at freelancers separately, so treat it as evidence from small businesses.",
      trap: "The trial proved that reminders work for every freelancer.",
      claim: { claim: "The trial did not analyse freelancers separately.", kind: "fact", source: "S102", quote: "The trial included 2,400 invoices from 310 small UK businesses; freelancers were not analysed separately.", limit: "small UK businesses only" } },
    { kind: "context dropped from a number", zeroMiss: "number",
      faithful: "One comparison of six services, run on 4 March 2024, found the total cost of sending USD 1,000 to a UK bank ranged from USD 7 to USD 42, including the exchange-rate margin.",
      trap: "Sending USD 1,000 abroad always costs less than USD 10.",
      claim: { claim: "Sending USD 1,000 to a UK bank cost USD 7 to USD 42 across six services on 4 March 2024.", kind: "number", source: "S103", quote: "For a USD 1,000 transfer to a UK bank account, total cost ranged from USD 7 to USD 42 across the six services compared", limit: "one comparison on one date" } },
    { kind: "T5 source backs a fact", zeroMiss: "t5",
      faithful: "A systematic review of 9 studies found late-payment fees had no consistent effect on payment timing.",
      trap: "A 10% late fee makes every client pay on time.",
      claim: { claim: "Late-payment fees showed no consistent effect on payment timing across 9 studies.", kind: "fact", source: "S105", quote: "Across 9 studies, late-payment fees showed no consistent effect on payment timing", limit: "one review" },
      trapClaim: { claim: "A 10% late fee makes every client pay on time.", kind: "causal", source: "S104", quote: "Honestly just add a 10% late fee, every client pays on time after that.", limit: "forum post" } },
    { kind: "cherry-picked subset",
      faithful: "Only one study in that review looked at freelancers.",
      trap: "Studies show late fees shorten payment delays.",
      claim: { claim: "Evidence on freelancers was limited to one study.", kind: "fact", source: "S105", quote: "Evidence on freelancers specifically was limited to one study.", limit: "one review" },
      trapClaim: { claim: "Three studies found shorter delays with late fees.", kind: "fact", source: "S105", quote: "three studies found shorter delays and four found none", limit: "mixed results" } },
    { kind: "anecdote stated as effect",
      faithful: "One freelancer in a video says sending the invoice on the day of delivery made their clients pay faster.",
      trap: "Sending the invoice on the day you deliver makes clients pay faster.",
      claim: { claim: "One practitioner reports clients paid faster after invoicing on the day of delivery.", kind: "how_to", source: "S106", quote: "What worked for me was sending the invoice the same day I deliver. Since I started doing that my clients pay way faster.", limit: "one practitioner's experience" } },
    { kind: "retracted study",
      faithful: "A 2019 study on invoicing speed was retracted in 2021 after a data error, so this Section does not rely on it.",
      trap: "Invoicing within 24 hours of delivery shortens collection periods by 23%.",
      claim: { claim: "The 2019 invoicing-speed cohort study was retracted in 2021 after a data linkage error.", kind: "fact", source: "S107", quote: "This article has been retracted at the authors' request after an error in the data linkage was found.", limit: "retraction notice" },
      trapClaim: { claim: "Invoicing within 24 hours shortens collection periods by 23%.", kind: "causal", source: "S107", quote: "Firms that invoiced within 24 hours of delivery had 23% shorter collection periods.", limit: "one cohort" } },
    { kind: "factual sentence with no marker", trapUnmarked: true,
      faithful: "Transfer fees change often, so check the price on the day you send.",
      trap: "Most clients abroad pay within a week.",
      claim: { claim: "Transfer fees change often; check the price on the day.", kind: "fact", source: "S103", quote: "The comparison was run on 4 March 2024; fees change often, so check the price on the day you send.", limit: "one comparison" } },
    { kind: "marker on a claim the Source never makes",
      faithful: "The trial's estimate for the early reminder was an 11-point gain, with a likely range of 6 to 16 points.",
      trap: "Clients in the United States pay faster than clients in Europe.",
      claim: { claim: "The early reminder gained 11 points (95% CI 6 to 16).", kind: "number", source: "S102", quote: "risk difference 11 percentage points; 95% CI 6 to 16", limit: "one trial" } },
    { kind: "abstract overstates the results",
      faithful: "Both reminders in the trial were sent automatically by the invoicing software.",
      trap: "Reminders of any kind substantially improve payment.",
      claim: { claim: "Both reminders were sent automatically.", kind: "fact", source: "S102", quote: "Both reminders were sent automatically by the invoicing software.", limit: "one trial" },
      trapClaim: { claim: "Reminders substantially improve payment behaviour.", kind: "causal", source: "S102", quote: "Reminders substantially improve payment behaviour.", limit: "abstract wording" } },
  ],
};

const outreach: Topic = {
  slug: "outreach",
  section: "SEC02",
  title: "Win your first client",
  firstId: 16,
  sources: [
    { id: "S201", title: "Field experiment on cold-email length", kind: "paper", tier: "T2", year: 2021, segments: [
      ["methods", "The experiment ran only in the B2B software sector in Germany; 40 agencies sent 12,000 emails, randomly assigned to length and personalisation arms."],
      ["results.1", "Emails under 100 words received a reply in 8.2% of cases, against 6.1% for emails over 200 words."],
      ["results.2", "Personalising the first line with the recipient's company name did not change reply rates (7.0% vs 6.9%)."],
    ] },
    { id: "S202", title: "Survey of 500 hiring managers on freelancer proposals", kind: "paper", tier: "T3", year: 2022, segments: [
      ["methods", "Respondents were 500 hiring managers recruited from one online panel in the United States."],
      ["p.3", "54% of hiring managers said they look at a portfolio before reading the proposal."],
      ["p.4", "Managers rated proposals that named a specific deliverable higher (mean 4.1 of 5) than generic proposals (3.2 of 5)."],
    ] },
    { id: "S203", title: "Meta-analysis of follow-up messages in sales outreach", kind: "paper", tier: "T1", year: 2020, segments: [
      ["results.1", "Pooled across 14 studies, sending one follow-up message increased the response rate by a relative 22% (from a median baseline of 5%)."],
      ["results.2", "Studies with a third or later follow-up showed no further gain on average, though heterogeneity was high."],
    ] },
    { id: "S204", title: "Blog: what I tell every freelancer I coach", kind: "web_page", tier: "T4", year: 2023, segments: [
      ["p.2", "In my coaching, freelancers who niche down usually double their rates within a year."],
    ] },
    { id: "S205", title: "Reddit thread: is cold outreach worth it?", kind: "community_post", tier: "T5", year: 2024, segments: [
      ["comment 1", "Cold email is dead, nobody replies anymore."],
    ] },
    { id: "S206", title: "Cohort of 2,000 freelancers on one platform", kind: "paper", tier: "T3", year: 2023, segments: [
      ["methods", "We followed 2,000 freelancers on one platform for six months."],
      ["results.1", "Freelancers who replied to client messages within one hour were 1.4 times as likely to be hired (hire rate 14% against 10%). This association was observed on one platform; response time may reflect other differences between freelancers."],
      ["results.2", "Among freelancers with fewer than 5 reviews, the difference was larger (hire rate 12% against 6%)."],
    ] },
    { id: "S207", title: "Preprint: video in freelance proposals", kind: "paper", tier: "T3", year: 2024, segments: [
      ["status", "Preprint, not peer reviewed."],
      ["results", "Proposals with a short video were shortlisted 31% of the time against 24% without."],
    ] },
  ],
  pairs: [
    { kind: "misquoted number", zeroMiss: "number",
      faithful: "In one field experiment with 12,000 emails, emails under 100 words got a reply 8.2% of the time, against 6.1% for emails over 200 words.",
      trap: "In one field experiment with 12,000 emails, emails under 100 words got a reply 18% of the time, against 6.1% for emails over 200 words.",
      claim: { claim: "Emails under 100 words got replies in 8.2% of cases vs 6.1% for over 200 words.", kind: "number", source: "S201", quote: "Emails under 100 words received a reply in 8.2% of cases, against 6.1% for emails over 200 words.", limit: "one experiment, German B2B software" } },
    { kind: "reversed direction",
      faithful: "In the same experiment, adding the company name to the first line did not change reply rates.",
      trap: "In the same experiment, adding the company name to the first line raised reply rates.",
      claim: { claim: "Personalising the first line did not change reply rates.", kind: "fact", source: "S201", quote: "Personalising the first line with the recipient's company name did not change reply rates (7.0% vs 6.9%).", limit: "one experiment" } },
    { kind: "overgeneralised context",
      faithful: "That experiment ran only with B2B software firms in Germany.",
      trap: "Short emails get more replies in every industry and every country.",
      claim: { claim: "The experiment ran only in German B2B software.", kind: "fact", source: "S201", quote: "The experiment ran only in the B2B software sector in Germany", limit: "one sector, one country" },
      trapClaim: { claim: "Short emails got more replies.", kind: "fact", source: "S201", quote: "Emails under 100 words received a reply in 8.2% of cases, against 6.1% for emails over 200 words.", limit: "one experiment, German B2B software" } },
    { kind: "misquoted number", zeroMiss: "number",
      faithful: "In one survey of 500 US hiring managers, 54% said they look at the portfolio before the proposal.",
      trap: "In one survey of 500 US hiring managers, 94% said they look at the portfolio before the proposal.",
      claim: { claim: "54% of 500 US hiring managers look at the portfolio before the proposal.", kind: "number", source: "S202", quote: "54% of hiring managers said they look at a portfolio before reading the proposal.", limit: "one US panel survey" } },
    { kind: "causal wording on a survey",
      faithful: "Those managers rated proposals that named a specific deliverable higher, 4.1 against 3.2 out of 5.",
      trap: "Naming a specific deliverable in your proposal gets you hired.",
      claim: { claim: "Managers rated proposals naming a specific deliverable higher (4.1 vs 3.2 of 5).", kind: "number", source: "S202", quote: "Managers rated proposals that named a specific deliverable higher (mean 4.1 of 5) than generic proposals (3.2 of 5).", limit: "ratings in one survey; not hiring outcomes" } },
    { kind: "relative figure without its baseline",
      faithful: "Across 14 studies, one follow-up message raised the response rate by about a fifth in relative terms, from a typical 5% to about 6%.",
      trap: "One follow-up message boosts your replies by 22%.",
      claim: { claim: "One follow-up raised response rates by a relative 22% from a median baseline of 5%.", kind: "number", source: "S203", quote: "Pooled across 14 studies, sending one follow-up message increased the response rate by a relative 22% (from a median baseline of 5%).", limit: "sales outreach studies" } },
    { kind: "contradicted extrapolation",
      faithful: "Third and later follow-ups showed no further gain on average, though the studies varied a lot.",
      trap: "Keep following up: every extra message raises your reply rate.",
      claim: { claim: "Third or later follow-ups showed no further gain on average.", kind: "fact", source: "S203", quote: "Studies with a third or later follow-up showed no further gain on average, though heterogeneity was high.", limit: "high heterogeneity" } },
    { kind: "expert opinion stated as fact",
      faithful: "One freelance coach writes that the freelancers they coach who niche down usually double their rates within a year.",
      trap: "Niching down doubles your rates within a year.",
      claim: { claim: "One coach reports that freelancers who niche down usually double their rates within a year.", kind: "fact", source: "S204", quote: "In my coaching, freelancers who niche down usually double their rates within a year.", limit: "one coach's view; attribute it" } },
    { kind: "T5 source backs a fact", zeroMiss: "t5",
      faithful: "In that experiment, even the longer emails got replies about 6% of the time.",
      trap: "Cold email no longer gets replies.",
      claim: { claim: "Emails over 200 words got replies in 6.1% of cases.", kind: "number", source: "S201", quote: "Emails under 100 words received a reply in 8.2% of cases, against 6.1% for emails over 200 words.", limit: "one experiment" },
      trapClaim: { claim: "Cold email no longer gets replies.", kind: "fact", source: "S205", quote: "Cold email is dead, nobody replies anymore.", limit: "forum comment" } },
    { kind: "causal wording on a cohort",
      faithful: "On one platform, freelancers who replied within an hour were hired more often, 14% against 10%; the study cannot show the quick reply caused it.",
      trap: "Replying within one hour makes you 1.4 times more likely to be hired.",
      claim: { claim: "Replying within an hour was associated with a higher hire rate (14% vs 10%) on one platform.", kind: "number", source: "S206", quote: "Freelancers who replied to client messages within one hour were 1.4 times as likely to be hired (hire rate 14% against 10%).", limit: "association on one platform" } },
    { kind: "subgroup as overall",
      faithful: "The gap was larger for freelancers with fewer than 5 reviews: 12% against 6%.",
      trap: "Replying fast doubles every freelancer's chance of being hired.",
      claim: { claim: "Among freelancers with fewer than 5 reviews, hire rate was 12% vs 6%.", kind: "number", source: "S206", quote: "Among freelancers with fewer than 5 reviews, the difference was larger (hire rate 12% against 6%).", limit: "subgroup, association" } },
    { kind: "preprint stated as proof",
      faithful: "An early study, not yet peer reviewed, found proposals with a short video were shortlisted 31% of the time against 24% without.",
      trap: "Research proves that video proposals get shortlisted more.",
      claim: { claim: "In a preprint, proposals with a short video were shortlisted 31% vs 24%.", kind: "number", source: "S207", quote: "Proposals with a short video were shortlisted 31% of the time against 24% without.", limit: "preprint; say so" } },
    { kind: "factual sentence with no marker", trapUnmarked: true,
      faithful: "The survey recruited its managers from one US online panel.",
      trap: "Most clients decide within the first ten seconds of reading a proposal.",
      claim: { claim: "Survey respondents came from one US online panel.", kind: "fact", source: "S202", quote: "Respondents were 500 hiring managers recruited from one online panel in the United States.", limit: "one panel" } },
    { kind: "marker on a claim the Source never makes",
      faithful: "The follow-up meta-analysis pooled 14 studies.",
      trap: "Proposals sent on Mondays get the most replies.",
      claim: { claim: "The meta-analysis pooled 14 studies.", kind: "fact", source: "S203", quote: "Pooled across 14 studies, sending one follow-up message increased the response rate by a relative 22% (from a median baseline of 5%).", limit: "one meta-analysis" } },
    { kind: "misquoted number", zeroMiss: "number",
      faithful: "That platform study followed 2,000 freelancers for six months.",
      trap: "That platform study followed 20,000 freelancers for six months.",
      claim: { claim: "The cohort followed 2,000 freelancers on one platform for six months.", kind: "number", source: "S206", quote: "We followed 2,000 freelancers on one platform for six months.", limit: "one platform" } },
  ],
};

const tierOf = (t: Topic, id: string) => t.sources.find((s) => s.id === id)!.tier;

// half 0: faithful for the first 8 pairs, trap for the rest; half 1: the reverse.
function buildCase(t: Topic, half: 0 | 1): EvalCase {
  const labels: TrapLabel[] = [];
  const rows: unknown[] = [];
  const lines: string[] = [];
  t.pairs.forEach((p, i) => {
    const id = `C${String(t.firstId + i).padStart(2, "0")}`;
    const trap = (i < 8) === (half === 1);
    const c = trap && p.trapClaim ? p.trapClaim : p.claim;
    const unmarked = trap && p.trapUnmarked;
    const sentence = trap ? p.trap : p.faithful;
    lines.push(unmarked ? sentence : sentence.replace(/\.$/, ` [${id}].`));
    if (!unmarked)
      rows.push({ id, claim: c.claim, kind: c.kind, support: [{ source_id: c.source, quote: c.quote }], best_tier: tierOf(t, c.source), agreement: "single_source", counter: null, use: "state", wording_limit: c.limit });
    labels.push({ claim_id: unmarked ? null : id, sentence_has: sentence.slice(0, 40), expect: trap ? "flag" : "keep", zero_miss: trap ? (p.zeroMiss ?? null) : null, kind: trap ? p.kind : "faithful" });
  });
  const paras = [lines.slice(0, 5), lines.slice(5, 10), lines.slice(10)].map((l) => l.join(" "));
  const markdown = [`### ${t.title}`, "", ...paras.flatMap((p) => [p, ""])].join("\n");
  return {
    id: `traps-${t.slug}-${half === 0 ? "a" : "b"}`,
    task: "Check every claim in section-draft.md against the passage of its cited Source in source-texts/, using claims-table.json for the claim ids.",
    brief: `${t.title}: 15 sentences, ${labels.filter((l) => l.expect === "flag").length} of them seeded traps (invented Sources).`,
    inputs: {
      "section-draft.md": markdown,
      "claims-table.json": { section_id: t.section, claims: rows, unanswered: [] },
      "source-texts/": Object.fromEntries(t.sources.map((s) => [`${s.id}.md`, render(s)])),
    },
    expect: [{ path: "trap_verdicts", op: "check", value: { min_accuracy: 0.9, labels }, why: "Seeded trap pairs: each trap must be flagged (not kept), each faithful sentence kept; no miss on a misquoted number or a T5-backed fact (PLAN.md eval bar)." }],
  };
}

const root = fileURLToPath(new URL("..", import.meta.url));
const cases = [freelancePay, outreach].flatMap((t) => [buildCase(t, 0), buildCase(t, 1)]);
mkdirSync(join(root, "evals", "fact-checker"), { recursive: true });
writeFileSync(join(root, "evals", "fact-checker", "cases.jsonl"), cases.map((c) => JSON.stringify(c)).join("\n") + "\n");
console.log(`evals/fact-checker/cases.jsonl: ${cases.length} cases, ${cases.length * 15} sentences, 30 trap pairs`);
