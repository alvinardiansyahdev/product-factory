import type { z } from "zod";
import { TopicScores } from "../scoring/topic.ts";
import { CandidateTopicList, CommunitySignals, CompetitorMap, MarketplaceObservations, PainPointList, WebSignals } from "./flow-a.ts";
import { Blueprint } from "./flow-b.ts";
import { AssetSet, ClaimsTable, EditedSection, FactCheckReport, ResearchBrief, SectionDraft, WebSources } from "./flow-c.ts";
import { KnowledgeItems, SkillAudit, SkillDraft, SkillScope, SourceCandidates, VettedSourcePack } from "./forge.ts";

// Output schemas named by agent contracts. `null` means the schema is not designed yet; the
// milestone that first runs the agent must replace it (flow lint refuses agents with a null
// schema). Listed by flow so the gap is visible.
export const OUTPUT_SCHEMAS: Record<string, z.ZodType | null> = {
  // Flow A — M6
  WebSignals,
  MarketplaceObservations,
  CommunitySignals,
  PainPointList,
  CandidateTopicList,
  CompetitorMap,
  TopicScores,
  // Flow B — M7
  Blueprint,
  // Flow C — M8
  ResearchBrief,
  WebSources,
  ClaimsTable,
  SectionDraft,
  FactCheckReport,
  EditedSection,
  AssetSet,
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
