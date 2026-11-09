import { z } from "zod";
import type { Registry } from "../../src/core/registry.ts";

const ToySummary = z.strictObject({ title: z.string().min(1), points: z.array(z.string().min(1)).min(1).max(3) });

const words = (v: unknown) => (typeof v === "string" ? v.trim().split(/\s+/).filter(Boolean).length : 0);

export const registry: Registry = {
  schemas: { ToySummary },
  scripts: {
    countWords: (inputs) => ({ words: words(inputs["text.json"]) }),
    assemble: (inputs) => {
      const summary = ToySummary.parse(inputs["summary.json"]);
      const measures = inputs["measures.json"] as { measure: { words: number } }[];
      return { title: summary.title, points: summary.points.map((p, i) => ({ point: p, words: measures[i]?.measure.words ?? 0 })) };
    },
  },
  checks: {
    pointsUnderLimit: (out) => {
      const r = ToySummary.safeParse(out);
      if (!r.success) return ["not a ToySummary"];
      return r.data.points.filter((p) => p.split(/\s+/).length > 15).map((p) => `point over 15 words: "${p}"`);
    },
  },
};
