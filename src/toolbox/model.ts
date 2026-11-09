import { createHash } from "node:crypto";
import { z } from "zod";

// A Tool lives at <shelf>/<name>/v<N>/ with these three files. A shelf is one agent's
// private `agents/<agent>/toolbox/` or the shared `toolbox/shared/`.
export const TOOL_FILES = { manifest: "manifest.json", code: "index.ts", tests: "index.test.ts" } as const;

export const toolName = z.string().regex(/^[a-z][a-z0-9-]{1,48}$/, "kebab-case, 2-49 chars");

const jsonSchemaObject = z.record(z.string(), z.unknown()).refine((s) => s.type === "object", "must be a JSON Schema with type 'object'");

// What an agent submits through toolbox_propose.
export const Proposal = z.strictObject({
  tool: toolName,
  purpose: z.string().min(10).max(300),
  tags: z.array(z.string().min(1)).max(12).default([]),
  input_schema: jsonSchemaObject,
  output_schema: jsonSchemaObject,
  network_reason: z.string().min(10).optional(),
  code: z.string().min(1),
  tests: z.string().min(1),
  why_not_existing: z.string().default(""),
});
export type Proposal = z.infer<typeof Proposal>;

export const Manifest = z.strictObject({
  name: toolName,
  version: z.number().int().positive(),
  purpose: z.string(),
  tags: z.array(z.string()),
  input_schema: jsonSchemaObject,
  output_schema: jsonSchemaObject,
  network_reason: z.string().optional(),
  created_by: z.string(),
  created_at: z.string(),
  based_on: z.string().optional(),
  why_not_existing: z.string(),
});
export type Manifest = z.infer<typeof Manifest>;

// A Tool version's lifecycle. Derived from its use ledger and the user's rejection file,
// never stored as a mutable field, so concurrent calls only ever append.
export type ToolStatus = "draft" | "stable" | "rejected";
export const STABLE_AFTER = 3;

export type ToolUse = { at: string; agent: string; step_dir: string; ok: boolean; error?: string; ms: number };

export type Shelf = { kind: "private"; agent: string; dir: string } | { kind: "shared"; dir: string };

export type ToolVersion = {
  shelf: Shelf;
  manifest: Manifest;
  dir: string;
  hash: string;
  status: ToolStatus;
  successes: number;
};

export const ref = (v: Pick<ToolVersion, "shelf" | "manifest">) =>
  `${v.shelf.kind === "shared" ? "shared" : v.shelf.agent}/${v.manifest.name}@v${v.manifest.version}`;

export function hashTool(files: { manifest: string; code: string; tests: string }): string {
  const h = createHash("sha256");
  for (const part of [files.manifest, files.code, files.tests]) h.update(part).update("\0");
  return h.digest("hex").slice(0, 16);
}

export function statusOf(uses: ToolUse[], rejected: boolean): { status: ToolStatus; successes: number } {
  const successes = uses.filter((u) => u.ok).length;
  if (rejected) return { status: "rejected", successes };
  return { status: successes >= STABLE_AFTER ? "stable" : "draft", successes };
}
