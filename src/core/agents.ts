import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { parseFrontmatter } from "./frontmatter.ts";

export const MODEL_IDS = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
} as const;

export const FLOWS = ["S", "A", "B", "C", "P1", "P2"] as const;

// The only Claude Code tools an agent may be granted. Write, Edit, Bash, Skill, and Agent are
// never allowed (ADR 0004, 0005); agents run code only through their Toolbox MCP server.
export const CLAUDE_TOOLS = ["Read", "WebSearch", "WebFetch"] as const;
const WEB_TOOLS: ReadonlySet<string> = new Set(["WebSearch", "WebFetch"]);

const slug = z.string().regex(/^[a-z][a-z0-9-]*$/, "kebab-case");
const sentence = z
  .string()
  .min(10)
  .refine((s) => s.trim().endsWith(".") && !/\.\s+\S/.test(s.trim()), "exactly one sentence ending in '.'");

export const AgentContract = z
  .strictObject({
    name: slug,
    flow: z.enum(FLOWS),
    job: sentence,
    model: z.enum(["opus", "sonnet", "haiku"]),
    tools: z.array(z.enum(CLAUDE_TOOLS)).min(1),
    web_reason: sentence.optional(),
    skills: z.array(slug).min(1),
    inputs: z.array(z.string().min(1)).min(1),
    // Inputs a step may add, e.g. the previous draft and its audit when revising.
    optional_inputs: z.array(z.string().min(1)).optional(),
    output_schema: z.string().regex(/^[A-Z][A-Za-z]+$/, "PascalCase schema name"),
    never: z.array(sentence).min(1),
  })
  .refine((a) => a.tools.some((t) => WEB_TOOLS.has(t)) === (a.web_reason !== undefined), {
    message: "web_reason is required exactly when the agent has WebSearch or WebFetch",
    path: ["web_reason"],
  });
export type AgentContract = z.infer<typeof AgentContract>;

export const ArtifactStatus = z.enum(["stub", "draft", "approved"]);

export const PlaybookFront = z.strictObject({
  agent: slug,
  status: ArtifactStatus,
  mandatory_steps: z.array(z.string().min(1)),
});

export const SkillFront = z.strictObject({
  name: slug,
  status: ArtifactStatus,
  // 0 = built by hand to bootstrap the Forge; 1+ = built by Flow S.
  generation: z.number().int().min(0).optional(),
  summary: z.string().min(1),
  source_directions: z.string().min(1),
});

export const PLAYBOOK_HEADINGS = [
  "Purpose and definition of done",
  "Input checklist",
  "Procedure",
  "Decision rules",
  "Quality self-check",
  "Delivery",
  "Failure reporting",
] as const;

export type Agent = {
  contract: AgentContract;
  rolePrompt: string;
  playbook: { front: z.infer<typeof PlaybookFront>; body: string };
  dir: string;
};

export type Skill = { front: z.infer<typeof SkillFront>; body: string; dir: string };

function subdirs(path: string): string[] {
  return readdirSync(path, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

function parseWith<T>(schema: z.ZodType<T>, value: unknown, path: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(`${path}: ${z.prettifyError(result.error)}`);
  return result.data;
}

export function loadAgent(root: string, name: string): Agent {
  const dir = join(root, "agents", name);
  const agentPath = join(dir, "agent.md");
  const playbookPath = join(dir, "playbook.md");
  const agentDoc = parseFrontmatter(readFileSync(agentPath, "utf8"), agentPath);
  const contract = parseWith(AgentContract, agentDoc.front, agentPath);
  if (contract.name !== name) throw new Error(`${agentPath}: name '${contract.name}' must match folder '${name}'`);
  if (!existsSync(playbookPath)) throw new Error(`${dir}: missing playbook.md`);
  const pbDoc = parseFrontmatter(readFileSync(playbookPath, "utf8"), playbookPath);
  const front = parseWith(PlaybookFront, pbDoc.front, playbookPath);
  if (front.agent !== name) throw new Error(`${playbookPath}: agent '${front.agent}' must match folder '${name}'`);
  return { contract, rolePrompt: agentDoc.body, playbook: { front, body: pbDoc.body }, dir };
}

export function loadAgents(root: string): Agent[] {
  return subdirs(join(root, "agents")).map((name) => loadAgent(root, name));
}

// A Skill that is not in skills/ yet, e.g. a forge draft under evaluation.
export function skillFromMarkdown(markdown: string, dir: string): Skill {
  const doc = parseFrontmatter(markdown, join(dir, "SKILL.md"));
  return { front: parseWith(SkillFront, doc.front, join(dir, "SKILL.md")), body: doc.body, dir };
}

export function loadSkills(root: string): Map<string, Skill> {
  const skills = new Map<string, Skill>();
  for (const name of subdirs(join(root, "skills"))) {
    const dir = join(root, "skills", name);
    const path = join(dir, "SKILL.md");
    const doc = parseFrontmatter(readFileSync(path, "utf8"), path);
    const front = parseWith(SkillFront, doc.front, path);
    if (front.name !== name) throw new Error(`${path}: name '${front.name}' must match folder '${name}'`);
    skills.set(name, { front, body: doc.body, dir });
  }
  return skills;
}
