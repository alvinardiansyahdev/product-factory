// M2 acceptance: a real agent builds a Tool, a second call reuses it, a third modifies it into v2.
//
//   npm run spike:toolbox
//
// Uses the toy root (spikes/toy) so production toolboxes stay untouched. The spike's evidence is
// the toolbox's own call log (toolbox-calls.jsonl per step), not the agent's self-report.
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { loadAgent, loadSkills } from "../src/core/agents.ts";
import { buildTask, claudeInvoker } from "../src/core/agent-call.ts";
import { toClaudeJsonSchema } from "../src/core/claude-call.ts";
import { parseEnvelope, wireEnvelope } from "../src/schemas/envelope.ts";

const repo = fileURLToPath(new URL("..", import.meta.url));
const toyRoot = join(repo, "spikes", "toy");
const agent = loadAgent(toyRoot, "toy-analyst");
const skills = agent.contract.skills.map((s) => loadSkills(toyRoot).get(s)!);
const toolboxDir = join(toyRoot, "agents", "toy-analyst", "toolbox");
const outDir = join(repo, "workspace", "spikes", "toolbox");

const Result = z.strictObject({ tool_used: z.string(), top: z.array(z.strictObject({ word: z.string(), count: z.number() })) });

const TEXTS = [
  "The fox saw the dog. The dog saw the cat. A cat and a dog and a fox ran to the barn, and the barn was red.",
  "Rain fell on the hill. The hill was green and the rain was cold. Cold rain, green hill, grey sky over the hill.",
  "The Sun and the sun. THE river and The River ran to the sea, and the sea of the sun was a sea of light.",
];
const TOP5 = "Report the 5 most frequent words in text.txt with their counts.";
const CALLS = [
  { name: "1-build", text: TEXTS[0]!, task: TOP5 },
  { name: "2-reuse", text: TEXTS[1]!, task: TOP5 },
  { name: "3-modify", text: TEXTS[2]!, task: `${TOP5} This time count case-insensitively and leave out these stopwords: the, a, an, and, of, to, was, on.` },
];

type Logged = { op: string; tool?: string; ok?: boolean; based_on?: string | null; rejected?: string; hits?: string[] };

for (const d of readdirSync(toolboxDir)) if (d !== ".gitkeep") rmSync(join(toolboxDir, d), { recursive: true, force: true });
rmSync(outDir, { recursive: true, force: true });

const results: { name: string; calls: Logged[]; output: unknown }[] = [];
for (const call of CALLS) {
  const stepDir = join(outDir, call.name);
  mkdirSync(stepDir, { recursive: true });
  writeFileSync(join(stepDir, "text.txt"), call.text);
  const started = Date.now();
  const res = await claudeInvoker({
    agent,
    skills,
    task: buildTask(call.task, ["text.txt"], []),
    stepDir,
    attempt: 1,
    jsonSchema: toClaudeJsonSchema(wireEnvelope(Result)),
  });
  const logPath = join(stepDir, "toolbox-calls.jsonl");
  const calls: Logged[] = existsSync(logPath) ? readFileSync(logPath, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  const output = res.kind === "ok" ? parseEnvelope(Result, res.output) : res;
  results.push({ name: call.name, calls, output });
  console.log(`\n== ${call.name} (${Math.round((Date.now() - started) / 1000)}s, ${res.kind})`);
  for (const c of calls) console.log(`   ${c.op.padEnd(8)} ${c.tool ?? ""} ${c.ok === false ? "FAILED" : ""}${c.rejected ? `rejected: ${c.rejected}` : ""}${c.based_on ? ` based_on ${c.based_on}` : ""}${c.hits ? ` hits=${c.hits.join(",")}` : ""}`);
  console.log(`   output: ${JSON.stringify(output).slice(0, 400)}`);
}

const ops = (i: number, op: string) => results[i]!.calls.filter((c) => c.op === op && !c.rejected);
const runRef = (i: number) => ops(i, "run").filter((c) => c.ok).at(-1)?.tool;
const built = ops(0, "propose").at(-1)?.tool;
const toolName = built?.split("/")[1]?.split("@")[0];
const checks: [string, boolean][] = [
  ["call 1 searched before proposing", results[0]!.calls.findIndex((c) => c.op === "search") > -1 && results[0]!.calls.findIndex((c) => c.op === "search") < results[0]!.calls.findIndex((c) => c.op === "propose")],
  ["call 1 registered a tool as v1", /@v1$/.test(built ?? "")],
  ["call 1 ran that tool", built !== undefined && runRef(0) === built],
  ["call 2 proposed nothing", ops(1, "propose").length === 0],
  ["call 2 reused the call-1 tool", built !== undefined && runRef(1) === built],
  ["call 3 registered v2 of the same tool", ops(2, "propose").some((c) => c.tool === `toy-analyst/${toolName}@v2` && c.based_on === built)],
  ["call 3 ran v2", runRef(2) === `toy-analyst/${toolName}@v2`],
];
console.log("");
for (const [label, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
const passed = checks.filter(([, ok]) => ok).length;
console.log(`\n${passed}/${checks.length} checks; step dirs in ${outDir}`);
process.exit(passed === checks.length ? 0 : 1);
