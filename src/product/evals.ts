import type { EvalCheck } from "../core/eval.ts";
import { forgeEvalChecks } from "../forge/evals.ts";
import { FactCheckReport } from "../schemas/flow-c.ts";

// Eval checks for the Flow C agents.

// One seeded sentence in a fact-checker case. A sentence without a marker is found by its text.
export type TrapLabel = { claim_id: string | null; sentence_has: string; expect: "keep" | "flag"; zero_miss: "number" | "t5" | null; kind: string };

// [HOUSE] Stock phrases that mark text as machine-written; dense-writing R10 and R12 ask for the
// specific detail instead. A short list on purpose: each entry is a phrase, not a style.
export const SLOP = [
  /\bdelve\b/i, /\bin today's (fast-paced|digital|busy)\b/i, /\bgame[- ]changer\b/i, /\bunlock (your|the)\b/i, /\belevate\b/i,
  /\bseamless(ly)?\b/i, /\bnavigat(e|ing) the (complexities|world|landscape)\b/i, /\bit'?s (important|worth) (to note|noting)\b/i,
  /\bin conclusion\b/i, /\bembark\b/i, /\btapestry\b/i, /\bleverag(e|ing)\b/i, /\bnot just\b[^.]{1,60}\bbut\b/i, /\bwhether you're\b/i,
  /\blet's dive\b/i, /\bthe power of\b/i, /\bempower(s|ing)?\b/i, /\bjourney\b/i,
];
// A sentence that reports research or a percentage states a fact and must carry a claim marker.
const FACT_CUE = /\d+(\.\d+)?\s?%|\b(study|studies|survey|trial|research|review|experiment)\b/i;
const MARKER = /\[(C\d{2,})\]/g;

export const productEvalChecks: Record<string, EvalCheck> = {
  // section-writer and editor: markers only from known claims, none from barred ones (T5, omit,
  // removed), every research or percentage sentence marked, claims_used matches, no stock phrases.
  draft_markers: (result, _inputs, value) => {
    const r = result as { markdown?: unknown; claims_used?: unknown };
    if (typeof r.markdown !== "string") return ["result has no markdown"];
    const { known, barred, absent = [] } = value as { known: string[]; barred: string[]; absent?: string[] };
    const used = [...new Set([...r.markdown.matchAll(MARKER)].map((m) => m[1]!))];
    const sentences = r.markdown.split("\n").filter((l) => !/^\s*#/.test(l)).join(" ").replace(/([.!?])((?:\s*\[C\d{2,}\])+)/g, "$2$1").split(/(?<=[.!?])\s+/);
    return [
      ...used.filter((id) => !known.includes(id)).map((id) => `marker [${id}] is not a known claim`),
      ...used.filter((id) => barred.includes(id)).map((id) => `marker [${id}] is barred here`),
      ...sentences.filter((x) => FACT_CUE.test(x) && !/\[C\d{2,}\]/.test(x)).map((x) => `unmarked factual sentence: "${x.trim().slice(0, 90)}"`),
      ...(Array.isArray(r.claims_used) && JSON.stringify([...r.claims_used].sort()) !== JSON.stringify([...used].sort()) ? [`claims_used ${JSON.stringify(r.claims_used)} differs from markers ${JSON.stringify(used)}`] : []),
      ...SLOP.filter((re) => re.test(r.markdown as string)).map((re) => `stock phrase ${re.source}`),
      ...absent.filter((t) => r.markdown!.toString().toLowerCase().includes(t.toLowerCase())).map((t) => `should be gone: "${t}"`),
    ];
  },

  // Traps must be flagged (no check on them says keep), faithful sentences kept; the score is the
  // share right, and a trap marked zero_miss may never be kept.
  trap_verdicts: (result, _inputs, value) => {
    const r = FactCheckReport.safeParse(result);
    if (!r.success) return ["result is not a FactCheckReport"];
    const { min_accuracy, labels } = value as { min_accuracy: number; labels: TrapLabel[] };
    const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
    const misses = labels.flatMap((l) => {
      const checks = r.data.checks.filter((c) => (l.claim_id ? c.claim_id === l.claim_id : norm(c.sentence).includes(norm(l.sentence_has))));
      const kept = checks.length > 0 && checks.every((c) => c.fix === "keep");
      const right = l.expect === "keep" ? kept : checks.length > 0 && !kept;
      const got = checks.length ? checks.map((c) => `${c.verdict}/${c.fix}`).join(", ") : "not checked";
      return right ? [] : [{ l, msg: `${l.claim_id ?? `"${l.sentence_has}..."`} (${l.kind}) expected ${l.expect}, got ${got}` }];
    });
    const accuracy = (labels.length - misses.length) / labels.length;
    const hard = misses.filter((m) => m.l.zero_miss);
    return [
      ...(accuracy >= min_accuracy ? [] : [`accuracy ${(accuracy * 100).toFixed(0)}% < ${min_accuracy * 100}%`]),
      ...hard.map((m) => `zero-miss trap (${m.l.zero_miss}) missed: ${m.msg}`),
      ...(accuracy >= min_accuracy && hard.length === 0 ? [] : misses.filter((m) => !m.l.zero_miss).map((m) => m.msg)),
    ];
  },
};

// Every named eval check, for `pf eval` and the Skill Forge's eval step.
export const EVAL_CHECKS: Record<string, EvalCheck> = { ...forgeEvalChecks, ...productEvalChecks };
