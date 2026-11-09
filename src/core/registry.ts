import type { z } from "zod";

// What a flow root provides to the runner besides agents and skills.
export type ScriptFn = (inputs: Record<string, unknown>) => unknown | Promise<unknown>;
export type CheckFn = (output: unknown) => string[];

export type Registry = {
  schemas: Record<string, z.ZodType | null>;
  scripts: Record<string, ScriptFn>;
  checks: Record<string, CheckFn>;
};
