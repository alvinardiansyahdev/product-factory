import { z } from "zod";

// Every agent call returns this envelope. `playbook_trace` is how the runner verifies the
// agent followed its Playbook; `blocked` is the only allowed answer to missing inputs.
export const PlaybookStep = z.strictObject({
  step: z.string().min(1).describe("The step id exactly as the Playbook writes it, e.g. S1; not its title."),
  status: z.enum(["done", "skipped"]),
  reason: z.string().min(1).optional(),
  evidence_ids: z.array(z.string()),
});

export function agentEnvelope<T extends z.ZodType>(result: T) {
  return z.discriminatedUnion("status", [
    z.strictObject({
      status: z.literal("ok"),
      playbook_trace: z.array(PlaybookStep).min(1),
      result,
    }),
    z.strictObject({
      status: z.literal("blocked"),
      blocked_reason: z.string().min(1),
      missing_inputs: z.array(z.string()),
    }),
  ]);
}

// What is sent to `claude --json-schema`. The StructuredOutput tool requires an object at the
// root, so the ok/blocked union is flattened here and re-checked by `parseEnvelope`.
export function wireEnvelope<T extends z.ZodType>(result: T) {
  return z.strictObject({
    status: z.enum(["ok", "blocked"]),
    playbook_trace: z.array(PlaybookStep).describe("Every Playbook step you executed or skipped. Empty only when blocked."),
    result: result.nullable().describe("Your result when status is ok; null when blocked."),
    blocked_reason: z.string().nullable().describe("Why you are blocked; null when ok."),
    missing_inputs: z.array(z.string()).describe("Missing or unusable input files; empty when ok."),
  });
}

// Normalises a wire answer into the strict envelope and validates it.
export function parseEnvelope<T extends z.ZodType>(result: T, raw: unknown) {
  if (raw !== null && typeof raw === "object" && "status" in raw) {
    const r = raw as Record<string, unknown>;
    const shaped =
      r.status === "ok"
        ? { status: "ok", playbook_trace: r.playbook_trace, result: r.result }
        : { status: r.status, blocked_reason: r.blocked_reason, missing_inputs: r.missing_inputs };
    return agentEnvelope(result).safeParse(shaped);
  }
  return agentEnvelope(result).safeParse(raw);
}

export type PlaybookStep = z.infer<typeof PlaybookStep>;

// Returns the mandatory steps that are missing or were skipped.
// A step reported as "S1. Read each Source" counts as S1: models sometimes copy the heading.
export function missingMandatorySteps(trace: readonly PlaybookStep[], mandatory: readonly string[]): string[] {
  const done = trace.filter((s) => s.status === "done").map((s) => s.step.trim());
  return mandatory.filter((id) => !done.some((step) => step === id || step.startsWith(`${id}.`) || step.startsWith(`${id} `) || step.startsWith(`${id}:`)));
}
