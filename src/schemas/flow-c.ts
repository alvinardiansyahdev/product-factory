import { z } from "zod";
import { SourceId } from "../sources/model.ts";
import { SectionId } from "./flow-b.ts";

// Flow C (Product Build) agent outputs, one Section at a time: research brief -> web sources ->
// claims table -> draft -> fact-check report -> edited Section; then the asset set. Fields are
// nullable rather than optional: `claude --json-schema` wants every key present.

const text = z.string().min(1);
const QuestionId = z.string().regex(/^Q\d{1,2}$/);
export const ClaimId = z.string().regex(/^C\d{2,}$/);
const quote = z.string().min(20).max(800).describe("Copied word for word from the Source text.");

// research-planner.
export const ResearchBrief = z.strictObject({
  section_id: SectionId,
  questions: z
    .array(z.strictObject({ id: QuestionId, question: text, kind: z.enum(["fact", "number", "how_to", "definition", "practice"]) }))
    .min(1)
    .describe("What the Section must be able to state, each answerable from a Source."),
  scholarly_queries: z.array(z.strictObject({ query: text, question_ids: z.array(QuestionId).min(1), why: text })).describe("Keyword queries for OpenAlex, Europe PMC and Crossref."),
  web_queries: z.array(z.strictObject({ query: text, question_ids: z.array(QuestionId).min(1), why: text })).describe("For official guidance, platform documentation and practitioner pages the databases do not cover."),
  counter_queries: z.array(z.strictObject({ query: text, question_ids: z.array(QuestionId).min(1), claim_it_tests: text })).min(1),
  min_tier_for_facts: z.enum(["T1", "T2", "T3", "T4"]).describe("The weakest tier allowed to back a factual claim in this Section; T5 never backs one."),
  gaps: z.array(text),
});

// web-researcher.
export const WebSources = z.strictObject({
  pages: z.array(
    z.strictObject({
      url: z.string().url().describe("A page you opened; never a guessed URL."),
      kind: z.enum(["web_page", "guideline", "paper", "book"]),
      question_ids: z.array(QuestionId).min(1),
      quotes: z.array(quote).min(1),
      why: text,
    }),
  ),
  searches: z.array(text),
  gaps: z.array(text),
});

// evidence-synthesizer.
export const ClaimsTable = z.strictObject({
  section_id: SectionId,
  claims: z.array(
    z.strictObject({
      id: ClaimId,
      claim: text,
      kind: z.enum(["fact", "number", "causal", "how_to", "definition"]),
      support: z.array(z.strictObject({ source_id: SourceId, quote })).min(1),
      best_tier: z.enum(["T1", "T2", "T3", "T4", "T5"]),
      agreement: z.enum(["agrees", "mixed", "conflicts", "single_source"]),
      counter: z.string().nullable().describe("What the counter-evidence search found; null when it found nothing."),
      use: z.enum(["state", "qualify", "omit"]),
      wording_limit: text.describe("How far the evidence lets the writer go, e.g. 'one survey of UK freelancers; do not generalise'."),
    }),
  ),
  unanswered: z.array(z.strictObject({ question_id: QuestionId, why: text })),
});

// section-writer.
export const SectionDraft = z.strictObject({
  section_id: SectionId,
  title: text,
  markdown: text.describe("The Section in Markdown. Mark each sentence that uses a claim with its id in brackets, e.g. [C03]."),
  claims_used: z.array(ClaimId),
});

// fact-checker.
export const FactCheckReport = z.strictObject({
  section_id: SectionId,
  checks: z.array(
    z.strictObject({
      claim_id: ClaimId.nullable().describe("null for a factual sentence that carries no claim marker."),
      sentence: text.describe("The sentence as it appears in the draft."),
      verdict: z.enum(["supported", "partly_supported", "unsupported", "contradicted"]),
      source_id: SourceId.nullable(),
      passage: z.string().nullable().describe("The passage that decides the verdict, copied word for word; null when none exists."),
      problem: z.string().nullable(),
      fix: z.enum(["keep", "rewrite", "soften", "remove"]),
      suggested: z.string().nullable().describe("The corrected sentence for rewrite or soften; null otherwise."),
    }),
  ),
  pass: z.boolean().describe("true only when every check is keep or has a fix the editor can apply without new evidence."),
});

// editor.
export const EditedSection = z.strictObject({
  section_id: SectionId,
  title: text,
  markdown: text.describe("The final Section. Keep each claim marker [C03] on the sentence that uses it."),
  fact_check_applied: z.array(z.strictObject({ sentence: text, action: z.enum(["kept", "rewritten", "softened", "removed"]) })),
  cuts: z.array(z.strictObject({ what: text, why: text })),
});

// asset-designer.
export const AssetSet = z.strictObject({
  assets: z
    .array(
      z.strictObject({
        id: z.string().regex(/^A\d{2,}$/),
        title: text,
        kind: z.enum(["checklist", "worksheet", "template", "tracker", "script_set"]),
        section_id: SectionId.describe("The Section the buyer uses it in."),
        use_when: text.describe("The moment the buyer opens it, as an if-then."),
        markdown: text.describe("The printable asset in Markdown, including one filled-in example."),
        csv: z.string().nullable().describe("For a tracker or template meant for a spreadsheet: the header row and one example row as CSV; null otherwise."),
      }),
    )
    .min(1),
});
