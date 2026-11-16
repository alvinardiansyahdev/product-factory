import { z } from "zod";
import { SourceId } from "../sources/model.ts";

// Flow B (Product Strategist) output: the Blueprint, a Product Charter plus its outline of
// Sections. The field groups follow the output rules of the strategist's Skills:
// specificity R16, transformation-map R13, positioning R14, product-promise R18, dense-product R13.
// Fields are nullable rather than optional: `claude --json-schema` wants every key present.

const text = z.string().min(1);
const ids = z.array(SourceId);

// A Point A part either cites the buyers' own words or is marked as a gap (transformation-map R12).
const Evidenced = z.strictObject({
  text,
  source_ids: ids.describe("Sources in sources.json that show this; empty only when gap is true."),
  gap: z.boolean().describe("true when no buyer evidence backs this part; the text then says what is missing."),
});

export const SectionId = z.string().regex(/^SEC\d{2,}$/);

export const Charter = z.strictObject({
  topic_id: z.string().regex(/^CT\d{2,}$/),
  audience: z.strictObject({
    ladder: z
      .array(z.strictObject({ rung: z.enum(["Broad", "Narrower", "Specific"]), who: text, qualifiers_added: z.array(text) }))
      .min(2),
    who: text.describe("The final [who] phrase, as it appears in the Product Promise."),
    verdict: z.enum(["too_broad", "too_narrow", "about_right"]),
    ratio_estimate: z.string().nullable().describe("Rough order of magnitude, its denominator and how it was estimated; null when not estimated."),
    signals: z.array(z.strictObject({ signal: text, source_ids: ids, limit: text.describe("What this signal cannot show; mark T5 numbers as illustration.") })).min(1),
    warnings: z.array(text),
  }),
  point_a: z.strictObject({
    feels: Evidenced,
    fears: Evidenced,
    avoids: Evidenced,
    self_image: Evidenced,
    failed_fixes: z.array(Evidenced).describe("Fixes the buyer already tried that did not work."),
    doubts: z.array(Evidenced).describe("What makes the buyer hesitate to try a fix (anxiety, habit)."),
  }),
  point_b: z.strictObject({
    result: text.describe("The functional result, observable."),
    self_view: text.describe("The self-view the result restores."),
    observable_as: text.describe("How the buyer or someone else could see that Point B is reached."),
  }),
  transformation: text.describe("One sentence: from Point A to Point B."),
  steps: z.array(z.strictObject({ if_then: text.describe("When [situation], I will [action] (where, how).") })).min(1),
  time_to_result: z.strictObject({ claim: text, reasoning: text }),
  first_win: z.strictObject({ what: text, when: text, if_then: text }),
  positioning: z.strictObject({
    job: text,
    alternatives: z
      .array(z.strictObject({ name: text, leaves_unsolved: text, source_ids: ids }))
      .min(1)
      .describe("Status quo (doing nothing) first."),
    unique_value: text,
    category_frame: text,
    demand_verdict: z.enum(["real", "weak", "unproven"]),
    claim: text.describe("One-sentence positioning claim."),
    test: text.describe("The cheapest test that could break the positioning."),
  }),
  promise: z.strictObject({
    sentence: text.describe("I help [who], with [a problem that's getting worse], get to [Point B], in [how long]."),
    slots: z
      .array(z.strictObject({ slot: z.enum(["who", "problem", "result", "time"]), wording: text, from: text.describe("The Charter field this wording comes from.") }))
      .length(4),
    usp: text,
    claim_check: z
      .array(
        z.strictObject({
          claim: text,
          kind: z.enum(["objective", "puffery"]),
          evidence: z.string().nullable().describe("The evidence held now; null when none."),
          source_ids: ids,
          verdict: z.enum(["keep", "reword", "cut"]),
          counter_evidence: z.string().nullable(),
          review_flag: z.enum(["earnings", "health", "typical_result"]).nullable(),
        }),
      )
      .min(1),
  }),
  format: z.strictObject({ choice: z.enum(["ebook", "digital_asset", "both"]), reason: text }),
});

export const Blueprint = Charter.extend({
  sections: z
    .array(
      z.strictObject({
        id: SectionId,
        title: text,
        delivers: text,
        ends_in: text.describe("The action the buyer takes or the output they have at the end."),
        length: text.describe("Rough length: pages, prompts or fields."),
        moves_toward: z.enum(["first_win", "point_b"]),
      }),
    )
    .min(1),
  cut_list: z.array(z.strictObject({ topic: text, why: text })),
  open_flags: z.array(text).describe("For the owner: e.g. promise too big for a short product, possibly too thin to sell."),
  watch_after_launch: z.array(text),
});
export type Blueprint = z.infer<typeof Blueprint>;
