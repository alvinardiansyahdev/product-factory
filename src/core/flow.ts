import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";

// A ref names where a step input comes from:
//   run.input[.path]            the run's input
//   run.owner_notes             the owner's notes from rejected gates, oldest first
//   steps.<id>.output[.path]    an earlier step's output (inside a foreach, a sibling first)
//   item                        the current foreach item
export const Ref = z.string().regex(/^(run\.input|run\.owner_notes|steps\.[a-z0-9-]+\.output|item)(\.[A-Za-z0-9_-]+)*$/, "invalid ref");

const id = z.string().regex(/^[a-z][a-z0-9-]*$/, "kebab-case step id");
const inputs = z.record(z.string().min(1), Ref).default({});

const AgentStep = z.strictObject({
  id,
  kind: z.literal("agent"),
  agent: z.string().min(1),
  task: z.string().min(1),
  inputs,
  checks: z.array(z.string()).default([]),
});

const ScriptStep = z.strictObject({
  id,
  kind: z.literal("script"),
  script: z.string().min(1),
  inputs,
  checks: z.array(z.string()).default([]),
});

const GateStep = z.strictObject({
  id,
  kind: z.literal("gate"),
  prompt: z.string().min(1),
  show: Ref,
  // A dedicated web screen for this decision; without it the generic review/edit card is used.
  view: z.enum(["topic-shortlist", "blueprint"]).optional(),
});

export type AgentStep = z.infer<typeof AgentStep>;
export type ScriptStep = z.infer<typeof ScriptStep>;
export type GateStep = z.infer<typeof GateStep>;
export type ForeachStep = {
  id: string;
  kind: "foreach";
  over: string;
  steps: Step[];
};
export type Step = AgentStep | ScriptStep | GateStep | ForeachStep;

const ForeachStep: z.ZodType<ForeachStep> = z.lazy(() =>
  z.strictObject({
    id,
    kind: z.literal("foreach"),
    over: Ref,
    steps: z.array(StepSchema).min(1),
  }),
);

const StepSchema: z.ZodType<Step> = z.lazy(() => z.union([AgentStep, ScriptStep, GateStep, ForeachStep]));

export const Flow = z
  .strictObject({
    name: z.string().regex(/^[a-z][a-z0-9-]*$/),
    description: z.string().min(1),
    steps: z.array(StepSchema).min(1),
  })
  .superRefine((flow, ctx) => {
    const seen = new Set<string>();
    const walk = (steps: Step[]) => {
      for (const s of steps) {
        if (seen.has(s.id)) ctx.addIssue({ code: "custom", message: `duplicate step id '${s.id}'` });
        seen.add(s.id);
        if (s.kind === "foreach") walk(s.steps);
      }
    };
    walk(flow.steps);
  });
export type Flow = z.infer<typeof Flow>;

export function loadFlow(path: string): Flow {
  const result = Flow.safeParse(parse(readFileSync(path, "utf8")));
  if (!result.success) throw new Error(`${path}: ${z.prettifyError(result.error)}`);
  return result.data;
}

// Resolves a ref against the run input, the outputs known so far, and the current foreach item.
export function resolveRef(ref: string, scope: { input: unknown; outputs: Map<string, unknown>; item?: unknown; owner_notes?: unknown[] }): unknown {
  const parts = ref.split(".");
  let value: unknown;
  let rest: string[];
  if (parts[0] === "run" && parts[1] === "owner_notes") {
    value = scope.owner_notes ?? [];
    rest = parts.slice(2);
  } else if (parts[0] === "run") {
    value = scope.input;
    rest = parts.slice(2);
  } else if (parts[0] === "item") {
    if (!("item" in scope)) throw new Error(`ref '${ref}' used outside a foreach`);
    value = scope.item;
    rest = parts.slice(1);
  } else {
    const stepId = parts[1] ?? "";
    if (!scope.outputs.has(stepId)) throw new Error(`ref '${ref}': step '${stepId}' has no output yet`);
    value = scope.outputs.get(stepId);
    rest = parts.slice(3);
  }
  for (const key of rest) {
    if (value === null || typeof value !== "object" || !(key in value)) throw new Error(`ref '${ref}': no '${key}'`);
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
