import type { z } from "zod";
import { KnowledgeItems, SkillAudit, SkillDraft, SkillScope, SourceCandidates, VettedSourcePack } from "./forge.ts";

// Output schemas named by agent contracts. `null` means the schema is not designed yet; the
// milestone that first runs the agent must replace it (flow lint refuses agents with a null
// schema). Listed by flow so the gap is visible.
export const OUTPUT_SCHEMAS: Record<string, z.ZodType | null> = {
  // Flow A — M6
  WebSignals: null,
  MarketplaceSignals: null,
  CommunitySignals: null,
  PainPointList: null,
  CandidateTopicList: null,
  CompetitorMap: null,
  TopicScores: null,
  // Flow B — M7
  Blueprint: null,
  // Flow C — M8
  ResearchBrief: null,
  WebSources: null,
  ClaimsTable: null,
  SectionDraft: null,
  FactCheckReport: null,
  EditedSection: null,
  AssetSet: null,
  // Flow P1 — M9
  CreatorFitList: null,
  OutreachDrafts: null,
  // Flow P2 — M10
  ReplyAssessment: null,
  CreatorVoiceProfile: null,
  EditionSection: null,
  PromoCheck: null,
  LaunchKitCopy: null,
  // Flow S — M5
  SkillScope,
  SourceCandidates,
  VettedSourcePack,
  KnowledgeItems,
  SkillDraft,
  SkillAudit,
};
