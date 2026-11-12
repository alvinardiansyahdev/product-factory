import { z } from "zod";
import { CandidateTopic } from "../scoring/topic.ts";
import { SourceId } from "../sources/model.ts";

// Flow A (Opportunity Research) agent outputs. Web agents return URLs and verbatim quotes; the
// flow scripts fetch each page, keep only quotes found word for word, and assign Source ids.
// Agents without web access cite Source ids the scripts gave them. Fields are nullable rather
// than optional: `claude --json-schema` wants every key present.

export const AudienceId = z.string().regex(/^A\d{2,}$/);
export const PainPointId = z.string().regex(/^PP\d{3,}$/);
const text = z.string().min(1);
const url = z.string().url().describe("A page you opened; never a guessed URL.");
const quote = z.string().min(25).max(600).describe("Copied word for word from the page or Source text.");
const SignalKind = z.enum(["complaint", "question", "request", "workaround", "spend"]);

// market-scout.
export const WebSignals = z.strictObject({
  audiences: z
    .array(
      z.strictObject({
        id: AudienceId,
        name: text.describe("Who, in a few words, specific enough that about 1 in 1,000 people fit."),
        pillar: z.enum(["Wealth", "Health", "Relationship", "none"]),
        situation: text.describe("What is happening in their life or work that hurts."),
      }),
    )
    .min(3),
  signals: z.array(z.strictObject({ audience_id: AudienceId, url, quote, kind: SignalKind, found_via: text })),
  community: z.strictObject({
    youtube_queries: z.array(z.strictObject({ audience_id: AudienceId, query: text })).describe("Searches whose video comments hold this audience's voice."),
    threads: z.array(z.strictObject({ audience_id: AudienceId, url, found_via: text })).describe("Public forum threads (Reddit and others) you located."),
  }),
  gaps: z.array(text),
});

// marketplace-analyst.
export const MarketplaceSignals = z.strictObject({
  products: z.array(
    z.strictObject({
      audience_id: AudienceId,
      url,
      platform: z.enum(["whop", "etsy", "gumroad", "other"]),
      title: text,
      price: z.string().nullable().describe("Exactly as shown on the page; null when no price is visible."),
      positioning: text.describe("What the listing promises, in your words."),
      complaints: z.array(z.strictObject({ quote })).describe("Weaknesses buyers name in reviews on that page."),
    }),
  ),
  gaps: z.array(text),
});

const Cited = z.strictObject({ source_id: SourceId, quote });

// community-analyst.
export const CommunitySignals = z.strictObject({
  themes: z.array(
    z.strictObject({
      audience_id: AudienceId,
      kind: SignalKind,
      theme: text.describe("The recurring question or frustration in one sentence."),
      quotes: z.array(Cited).min(1),
    }),
  ),
});

// pain-analyst. Ids and frequency are added by the script that checks each quote.
export const PainPointList = z.strictObject({
  pain_points: z.array(
    z.strictObject({
      audience_id: AudienceId,
      statement: text.describe("One problem, in the words buyers use."),
      pillar: z.enum(["Wealth", "Health", "Relationship", "none"]),
      motive: z.enum(["pain", "pleasure"]).describe("Owner decision 2026-11-12: there is no 'both'; a struggle that shows up in the day is pain."),
      pain_level: z.enum(["consistent", "worsening"]).describe("worsening: it gets worse if nothing is done."),
      buying_intent: z.enum(["none", "low", "medium", "high"]),
      buying_intent_reason: text,
      evidence: z.array(Cited).min(1),
    }),
  ),
});

// opportunity-generator. Ids and source_ids are added by a script from the Pain Points.
export const CandidateTopicList = z.strictObject({
  topics: z
    .array(
      CandidateTopic.omit({ id: true, source_ids: true }).extend({
        pain_point_ids: z.array(PainPointId).min(1),
        research_query: text.describe("Scholarly search terms for research that studies this problem for this audience."),
      }),
    )
    .min(30),
});

// competitor-analyst.
export const CompetitorMap = z.strictObject({
  topics: z.array(
    z.strictObject({
      topic_id: z.string().regex(/^CT\d{2,}$/),
      searches: z.array(text).min(1).describe("What you searched, so a gap claim can be checked."),
      products: z.array(
        z.strictObject({
          url,
          title: text,
          price: z.string().nullable().describe("Exactly as shown; null when not visible."),
          free: z.boolean(),
          covers: text,
          weakness: z.string().nullable(),
        }),
      ),
      gap: z.string().nullable().describe("What no product found covers; null when the Topic is well served."),
    }),
  ),
});

export type WebSignals = z.infer<typeof WebSignals>;
export type MarketplaceSignals = z.infer<typeof MarketplaceSignals>;
export type CommunitySignals = z.infer<typeof CommunitySignals>;
export type PainPointList = z.infer<typeof PainPointList>;
export type CandidateTopicList = z.infer<typeof CandidateTopicList>;
export type CompetitorMap = z.infer<typeof CompetitorMap>;
