import { z } from "zod";
import { MODEL_IDS, type AgentContract } from "./agents.ts";
import { MARKETPLACE_HOSTS } from "../sources/marketplaces.ts";

// `claude --json-schema` rejects Zod's default draft 2020-12 `$schema` URI, so output schemas
// are always converted through here.
export function toClaudeJsonSchema(schema: z.ZodType): object {
  return z.toJSONSchema(schema, { target: "draft-07" });
}

// Tools an agent must never have, even if a contract were edited by mistake. `--tools` already
// limits the built-in set to the contract's list; this is the second lock.
export const ALWAYS_DENIED = [
  "Bash",
  "Write",
  "Edit",
  "NotebookEdit",
  "Skill",
  "Agent",
  "Task",
  "Glob",
  "Grep",
  // Whop, Gumroad and Etsy forbid automated access (owner decision 2026-11-14); marketplace
  // evidence comes from the owner's screenshots instead.
  ...MARKETPLACE_HOSTS.map((h) => `WebFetch(domain:${h})` as const),
] as const;

export const TOOLBOX_MCP_PREFIX = "mcp__toolbox";

export type AgentCallSpec = {
  contract: Pick<AgentContract, "model" | "tools">;
  task: string;
  systemPromptFile: string;
  mcpConfigFile: string;
  jsonSchema?: object;
  modelOverride?: keyof typeof MODEL_IDS;
};

// Tool `--json-schema` adds by itself to deliver structured output.
export const STRUCTURED_OUTPUT_TOOL = "StructuredOutput";

// Second lock on CLAUDE.md loading next to `--setting-sources ""` (proven by spikes/isolation.ts).
export const AGENT_ENV = { CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" } as const;

// Builds the argv for one isolated, non-interactive agent call (ADR 0004). The caller runs it
// with cwd set to the step directory, stdin closed, and AGENT_ENV merged into the environment.
//
// Isolation facts proven by the spike:
// - `--tools` limits the built-in tools; `--allowedTools` only auto-approves.
// - `--setting-sources project` still loads CLAUDE.md from parent directories; "" does not.
// - Read is deliberately NOT auto-approved: reads inside cwd are allowed by default, reads
//   outside cwd need a permission that `-p` cannot grant, so they are denied.
export function buildAgentArgs(spec: AgentCallSpec): string[] {
  const tools = spec.contract.tools;
  const args = [
    "-p",
    spec.task,
    "--model",
    MODEL_IDS[spec.modelOverride ?? spec.contract.model],
    "--tools",
    tools.join(","),
    "--allowedTools",
    ...tools.filter((t) => t !== "Read"),
    TOOLBOX_MCP_PREFIX,
    "--disallowedTools",
    ...ALWAYS_DENIED,
    "--setting-sources",
    "",
    "--strict-mcp-config",
    "--mcp-config",
    spec.mcpConfigFile,
    "--disable-slash-commands",
    "--no-session-persistence",
    "--append-system-prompt-file",
    spec.systemPromptFile,
    "--output-format",
    "stream-json",
    "--verbose",
  ];
  if (spec.jsonSchema) args.push("--json-schema", JSON.stringify(spec.jsonSchema));
  return args;
}
