import { z } from "zod";

export const TIERS = ["T1", "T2", "T3", "T4", "T5"] as const;
export const Tier = z.enum(TIERS);
export type Tier = z.infer<typeof Tier>;

export const SourceKind = z.enum(["paper", "guideline", "book", "video", "web_page", "community_post", "pdf_upload", "dataset", "screenshot"]);
export type SourceKind = z.infer<typeof SourceKind>;

// Identifiers used to recognise the same Source found by different adapters.
export const SourceIds = z.strictObject({
  doi: z.string().optional(),
  pmid: z.string().optional(),
  pmcid: z.string().optional(),
  openalex: z.string().optional(),
  s2: z.string().optional(),
  youtube: z.string().optional(),
  url: z.string().optional(),
  file: z.string().optional(),
});
export type SourceIds = z.infer<typeof SourceIds>;

// Raw evidence-design labels as each database reports them; tiering reads these.
export const TierSignals = z.strictObject({
  pubmed_types: z.array(z.string()).optional(),
  s2_types: z.array(z.string()).optional(),
  openalex_type: z.string().optional(),
  crossref_type: z.string().optional(),
  retracted: z.boolean().optional(),
});
export type TierSignals = z.infer<typeof TierSignals>;

export const Metrics = z.strictObject({
  citations: z.number().optional(),
  views: z.number().optional(),
  likes: z.number().optional(),
  comments: z.number().optional(),
});

// What an adapter returns: one Source as one database sees it.
export const SourceCandidate = z.strictObject({
  kind: SourceKind,
  title: z.string().min(1),
  ids: SourceIds,
  authors: z.array(z.string()),
  year: z.number().int().optional(),
  venue: z.string().optional(),
  abstract: z.string().optional(),
  signals: TierSignals,
  open_access_url: z.string().optional(),
  metrics: Metrics.optional(),
  found_via: z.string().min(1),
});
export type SourceCandidate = z.infer<typeof SourceCandidate>;

export const TierDecision = z.strictObject({
  tier: Tier,
  reason: z.string().min(1),
  by: z.string().min(1),
});
export type TierDecision = z.infer<typeof TierDecision>;

export const SourceId = z.string().regex(/^S\d{3,}$/);

// A Source in the registry: candidates merged, an id, and a tier.
export const Source = SourceCandidate.omit({ found_via: true }).extend({
  id: SourceId,
  tier: TierDecision,
  excluded_reason: z.string().optional(),
  found_via: z.array(z.string()).min(1),
});
export type Source = z.infer<typeof Source>;

// Full text split at stable locations, so a quote can say where it came from.
export const TextSegment = z.strictObject({ locator: z.string().min(1), text: z.string() });
export type TextSegment = z.infer<typeof TextSegment>;
export const SourceText = z.strictObject({
  source_id: SourceId,
  origin: z.string().min(1),
  segments: z.array(TextSegment),
});
export type SourceText = z.infer<typeof SourceText>;
