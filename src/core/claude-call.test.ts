import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ALWAYS_DENIED, buildAgentArgs, toClaudeJsonSchema } from "./claude-call.ts";
import { parseEnvelope, wireEnvelope } from "../schemas/envelope.ts";

const valueAfter = (args: string[], flag: string) => args[args.indexOf(flag) + 1];
const valuesAfter = (args: string[], flag: string) => {
  const start = args.indexOf(flag) + 1;
  const end = args.findIndex((a, i) => i >= start && a.startsWith("--"));
  return args.slice(start, end === -1 ? undefined : end);
};

const spec = {
  contract: { model: "sonnet" as const, tools: ["Read" as const, "WebFetch" as const] },
  task: "do it",
  systemPromptFile: "/s/prompt.md",
  mcpConfigFile: "/s/mcp.json",
};

describe("buildAgentArgs (isolation facts from spikes/isolation.ts)", () => {
  const args = buildAgentArgs(spec);

  it("limits built-in tools to the contract", () => {
    expect(valueAfter(args, "--tools")).toBe("Read,WebFetch");
  });

  it("never auto-approves Read, so reads outside the step dir are denied", () => {
    expect(valuesAfter(args, "--allowedTools")).toEqual(["WebFetch", "mcp__toolbox"]);
  });

  it("loads no setting sources, so parent CLAUDE.md files stay out", () => {
    expect(valueAfter(args, "--setting-sources")).toBe("");
  });

  it("denies the dangerous tools explicitly", () => {
    expect(valuesAfter(args, "--disallowedTools")).toEqual([...ALWAYS_DENIED]);
  });

  it("uses only the given MCP config and disables skills and session persistence", () => {
    expect(args).toContain("--strict-mcp-config");
    expect(valueAfter(args, "--mcp-config")).toBe("/s/mcp.json");
    expect(args).toContain("--disable-slash-commands");
    expect(args).toContain("--no-session-persistence");
  });

  it("pins the exact model id", () => {
    expect(valueAfter(args, "--model")).toBe("claude-sonnet-5-5");
  });
});

describe("wire envelope schema", () => {
  it("has an object at the root, as the StructuredOutput tool requires", () => {
    const schema = toClaudeJsonSchema(wireEnvelope(z.object({ a: z.string() }))) as { type?: string; anyOf?: unknown };
    expect(schema.type).toBe("object");
    expect(schema.anyOf).toBeUndefined();
  });

  it("normalises wire answers into the strict envelope", () => {
    const result = z.object({ a: z.string() });
    const ok = parseEnvelope(result, {
      status: "ok",
      playbook_trace: [{ step: "s", status: "done", evidence_ids: [] }],
      result: { a: "x" },
      blocked_reason: null,
      missing_inputs: [],
    });
    expect(ok.success).toBe(true);
    const blocked = parseEnvelope(result, { status: "blocked", playbook_trace: [], result: null, blocked_reason: "no input", missing_inputs: ["a.json"] });
    expect(blocked.success && blocked.data.status).toBe("blocked");
    const okWithoutResult = parseEnvelope(result, { status: "ok", playbook_trace: [{ step: "s", status: "done", evidence_ids: [] }], result: null, blocked_reason: null, missing_inputs: [] });
    expect(okWithoutResult.success).toBe(false);
  });
});

describe("toClaudeJsonSchema", () => {
  it("does not emit the draft 2020-12 $schema that claude rejects", () => {
    const schema = toClaudeJsonSchema(z.object({ a: z.string() })) as { $schema?: string };
    expect(schema.$schema ?? "").not.toContain("2020-12");
  });
});
