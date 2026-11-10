import { z } from "zod";
import { SourceId, SourceKind, Tier } from "../sources/model.ts";

// Flow S (Skill Forge) agent outputs. Agents return these; scripts do everything that must be
// exact (fetching, ids, verbatim checks, rendering), so the agents never invent identifiers.
// Fields are nullable rather than optional: `claude --json-schema` wants every key present.

const QuestionId = z.string().regex(/^Q\d+$/);
const KnowledgeId = z.string().regex(/^K\d{3,}$/);
const RuleId = z.string().regex(/^R\d+$/);
const text = z.string().min(1);
const PerType = <T extends z.ZodType>(t: T) => z.strictObject({ research: t, practitioner_written: t, practitioner_video: t });

// skill-architect (skill-scoping R10).
export const SkillScope = z.strictObject({
  skill: z.string().regex(/^[a-z][a-z0-9-]*$/),
  key_question: text.describe("One focused question naming the task, who does it, and the setting."),
  task: text,
  performers: text.describe("Who does the task, and at what level of experience."),
  setting: text.describe("Where and under what constraints (time pressure, tools, other people)."),
  existing_material: z.array(text).describe("What was read during background preparation, by file or title."),
  practitioner_questions: z
    .array(
      z.strictObject({
        id: QuestionId,
        kind: z.enum(["step", "decision", "cue", "standard", "hard_case", "novice_error", "context", "concept"]),
        question: text,
      }),
    )
    .min(5),
  out_of_scope: z.array(text),
  source_directions: PerType(z.array(text).min(1)),
});

// source-scout (query-design R10-R11, source-discovery R1-R9).
export const SourceCandidates = z.strictObject({
  queries: z.array(
    z.strictObject({
      route: z.enum(["openalex", "pubmed", "europepmc", "youtube", "web"]),
      query: text.describe("Exactly as it should be run on that route."),
      purpose: z.enum(["support", "counter"]),
      question_ids: z.array(QuestionId).min(1),
    }),
  ),
  candidates: z.array(
    z.strictObject({
      title: text,
      url: z.string().url().describe("A page you located; never a guessed URL."),
      kind: SourceKind.extract(["paper", "guideline", "book", "web_page", "video"]),
      publisher: z.string().nullable(),
      found_via: text.describe("The search, citation chase, or page that led here."),
      question_ids: z.array(QuestionId).min(1),
      why: text,
    }),
  ),
  owner_requests: z.array(text).describe("Paywalled books, courses, or PDFs to ask the owner for."),
  gaps: z.array(text).describe("Questions or Source types with nothing found yet, and where you looked."),
});

// source-vetter (source-vetting R11, evidence-tiers R12-R13).
export const VettedSourcePack = z.strictObject({
  decisions: z.array(
    z.strictObject({
      source_id: SourceId,
      decision: z.enum(["include", "exclude"]),
      tier: Tier,
      who: text.describe("Who is behind the Source and their expertise on this topic."),
      lateral_check: text.describe("What other Sources say about this one."),
      conflicts: z.string().nullable(),
      recency: z.string().nullable().describe("Superseded, retracted, or dated; null when current."),
      reason: text,
    }),
  ),
  gaps: z.array(text),
});

// knowledge-extractor (knowledge-extraction R1-R11). Ids and text hashes are added by the
// script that checks each quote against the stored Source text.
export const KnowledgeItems = z.strictObject({
  items: z.array(
    z.strictObject({
      source_id: SourceId,
      locator: text,
      quote: z.string().min(25).max(1200).describe("Copied word for word from the Source text."),
      point: text,
      stance: z.enum(["supports", "qualifies", "contradicts"]),
      question_ids: z.array(QuestionId).min(1),
    }),
  ),
  unanswered_questions: z.array(QuestionId),
});

// skill-smith (skill-writing R9). A script renders SKILL.md from this and runs the lint.
export const SkillDraft = z.strictObject({
  summary: text,
  intro: text,
  rules: z
    .array(
      z.strictObject({
        id: RuleId,
        title: text,
        text,
        evidence: z.array(KnowledgeId),
        tags: z.array(z.enum(["USER", "HOUSE"])),
      }),
    )
    .min(1),
  worked_examples: z.array(text).min(1),
  counter_examples: z.array(text).min(1),
  disagreements: z.array(z.strictObject({ topic: text, knowledge_ids: z.array(KnowledgeId).min(2), resolution: text })),
  unanswered_questions: z.array(QuestionId),
});

// skill-auditor (skill-auditing R10).
export const SkillAudit = z.strictObject({
  rules: z.array(
    z.strictObject({
      rule_id: RuleId,
      verdict: z.enum(["traced", "house", "unsupported", "overstated", "cherry_picked", "misquoted"]),
      knowledge_ids: z.array(KnowledgeId),
      reason: text,
    }),
  ),
  critical_flaws: z.array(z.strictObject({ rule_id: RuleId.nullable(), flaw: text, fix: text })),
  weaknesses: z.array(z.strictObject({ rule_id: RuleId.nullable(), note: text })),
  verdict: z.enum(["pass", "revise", "reject"]),
});

export type SkillScope = z.infer<typeof SkillScope>;
export type SourceCandidates = z.infer<typeof SourceCandidates>;
export type VettedSourcePack = z.infer<typeof VettedSourcePack>;
export type KnowledgeItems = z.infer<typeof KnowledgeItems>;
export type SkillDraft = z.infer<typeof SkillDraft>;
export type SkillAudit = z.infer<typeof SkillAudit>;
