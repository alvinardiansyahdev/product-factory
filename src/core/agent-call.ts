import { spawn } from "node:child_process";
import { createWriteStream, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Agent, Skill } from "./agents.ts";
import { AGENT_ENV, buildAgentArgs } from "./claude-call.ts";

export type AgentRequest = {
  agent: Agent;
  skills: Skill[];
  task: string;
  stepDir: string;
  attempt: number;
  jsonSchema: object;
};

export type AgentResponse =
  | { kind: "ok"; output: unknown }
  | { kind: "usage_limited"; message: string; resumeAfter?: string }
  | { kind: "error"; message: string };

export type AgentInvoker = (req: AgentRequest) => Promise<AgentResponse>;

// How agents must use their Toolbox (ADR 0004). Same text for every agent.
export const TOOLBOX_RULES = [
  "## Your Toolbox",
  "",
  "You have no shell and cannot write files. When a job needs computation (counting, parsing, converting, aggregating), use a Tool:",
  "1. Call `toolbox_search` with the need in plain words.",
  "2. If a result fits (score of 0.5 or more and the purpose matches), call `toolbox_run` with it. Use `toolbox_describe` first if you need its input_schema.",
  "3. If one of your Tools almost fits, modify it: `toolbox_describe` it, then `toolbox_propose` under the same name with the changed code and tests.",
  "4. Only if nothing fits, `toolbox_propose` a new Tool, then `toolbox_run` it. Explain in `why_not_existing` why close matches do not fit.",
  "Your input files are in your current working directory; read them there by name. Inside a Tool's sandbox the same files appear at /work (read-only), a path that exists only for Tool code. Tools have no internet unless they declare `network_reason`.",
  "A proposal needs passing tests; if it is rejected, read the error, fix the code or tests, and propose again.",
  "",
];

const CODE_ROOT = fileURLToPath(new URL("../..", import.meta.url));

// The toolbox MCP server for one call, scoped to this agent and step dir. The agents root is
// derived from the agent's folder so toy roots (spikes/toy) get their own toolboxes.
export function toolboxMcpConfig(agent: Agent, stepDir: string) {
  return {
    mcpServers: {
      toolbox: {
        command: join(CODE_ROOT, "node_modules", ".bin", "tsx"),
        args: [join(CODE_ROOT, "src", "toolbox", "mcp-server.ts"), "--root", resolve(agent.dir, "..", ".."), "--agent", agent.contract.name, "--step-dir", stepDir],
      },
    },
  };
}

export function composeSystemPrompt(agent: Agent, skills: Skill[]): string {
  const c = agent.contract;
  return [
    `# You are the ${c.name} agent`,
    "",
    c.job,
    "",
    agent.rolePrompt,
    "",
    "## Never",
    ...c.never.map((n) => `- ${n}`),
    "",
    "## Your Playbook",
    "",
    "Follow it step by step on every call. Report every step in `playbook_trace` using the step ids below.",
    `Mandatory steps: ${agent.playbook.front.mandatory_steps.join(", ") || "(none declared)"}.`,
    "",
    agent.playbook.body,
    "",
    "## Your Skills",
    "",
    ...skills.flatMap((s) => [`### Skill: ${s.front.name}`, "", s.body, ""]),
    ...TOOLBOX_RULES,
    "## Delivery contract",
    "",
    "- Your working directory contains only your input files. Read them with the Read tool; read nothing else.",
    "- Return your answer only through the structured output.",
    '- If an input is missing or unusable, return status "blocked" with the reason and the missing inputs. Never guess.',
    '- Otherwise return status "ok", your `playbook_trace`, and the `result`.',
  ].join("\n");
}

export function buildTask(task: string, inputFiles: string[], retryErrors: string[]): string {
  const lines = [task, "", `Input files in your working directory: ${inputFiles.join(", ")}.`];
  if (retryErrors.length > 0) {
    lines.push("", "Your previous answer was rejected for these reasons. Fix them and answer again:", ...retryErrors.map((e) => `- ${e}`));
  }
  return lines.join("\n");
}

type ResultEvent = { type: "result"; is_error?: boolean; result?: string; structured_output?: unknown; subtype?: string };

const USAGE_LIMIT = /usage limit|rate.?limit|limit reached|too many requests|\b429\b/i;

// Interprets the final `result` event of a stream-json run.
export function interpretResult(event: ResultEvent | undefined, stderr: string): AgentResponse {
  if (!event) {
    const message = stderr.trim() || "no result event";
    return USAGE_LIMIT.test(message) ? { kind: "usage_limited", message } : { kind: "error", message };
  }
  if (event.is_error) {
    const message = String(event.result ?? event.subtype ?? "error");
    return USAGE_LIMIT.test(message) ? { kind: "usage_limited", message } : { kind: "error", message };
  }
  if (event.structured_output === undefined) return { kind: "error", message: "no structured_output in result" };
  return { kind: "ok", output: event.structured_output };
}

// The real invoker: one isolated `claude -p` call per attempt, raw stream kept on disk.
export const claudeInvoker: AgentInvoker = async (req) => {
  const promptFile = join(req.stepDir, "system-prompt.md");
  writeFileSync(promptFile, composeSystemPrompt(req.agent, req.skills));
  const mcpFile = join(req.stepDir, "mcp.json");
  writeFileSync(mcpFile, JSON.stringify(toolboxMcpConfig(req.agent, req.stepDir)));
  const args = buildAgentArgs({
    contract: req.agent.contract,
    task: req.task,
    systemPromptFile: promptFile,
    mcpConfigFile: mcpFile,
    jsonSchema: req.jsonSchema,
  });
  const rawPath = join(req.stepDir, `raw-attempt-${req.attempt}.jsonl`);
  const raw = createWriteStream(rawPath);
  return new Promise<AgentResponse>((resolve) => {
    const child = spawn("claude", args, { cwd: req.stepDir, env: { ...process.env, ...AGENT_ENV }, stdio: ["ignore", "pipe", "pipe"] });
    let buffer = "";
    let stderr = "";
    let result: ResultEvent | undefined;
    child.stdout.on("data", (chunk: Buffer) => {
      raw.write(chunk);
      buffer += chunk.toString("utf8");
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          const event = JSON.parse(line) as { type?: string };
          if (event.type === "result") result = event as ResultEvent;
        } catch {
          // non-JSON noise is kept in the raw file only
        }
      }
    });
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    child.on("error", (err) => resolve({ kind: "error", message: `spawn failed: ${err.message}` }));
    child.on("close", () => {
      raw.end();
      resolve(interpretResult(result, stderr));
    });
  });
};
