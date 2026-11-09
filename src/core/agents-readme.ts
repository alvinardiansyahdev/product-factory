import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { loadAgents, MODEL_IDS, FLOWS, type Agent } from "./agents.ts";

const FLOW_NAMES: Record<(typeof FLOWS)[number], string> = {
  S: "Flow S — Skill Forge",
  A: "Flow A — Opportunity Research",
  B: "Flow B — Product Strategist",
  C: "Flow C — Product Build",
  P1: "Flow P1 — Creator Outreach",
  P2: "Flow P2 — Partnership",
};

const cell = (s: string) => s.replaceAll("|", "\\|");

export function renderAgentsReadme(agents: readonly Agent[]): string {
  const lines = [
    "# Agents",
    "",
    "Generated from `agents/*/agent.md` by `npm run agents:readme`. Do not edit by hand.",
    "",
    "Each agent = contract (`agent.md`) + Playbook (`playbook.md`) + Toolbox (`toolbox/`) + the Skills it owns (`skills/`).",
    "",
  ];
  for (const flow of FLOWS) {
    const inFlow = agents.filter((a) => a.contract.flow === flow);
    if (inFlow.length === 0) continue;
    lines.push(`## ${FLOW_NAMES[flow]}`, "", "| Agent | Job | Tools | Skills | Model | Output | Playbook |", "|---|---|---|---|---|---|---|");
    for (const { contract: c, playbook } of inFlow) {
      lines.push(
        `| ${c.name} | ${cell(c.job)} | ${c.tools.join(", ")} | ${c.skills.join(", ")} | ${MODEL_IDS[c.model]} | ${c.output_schema} | ${playbook.front.status} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  writeFileSync(join(root, "agents", "README.md"), renderAgentsReadme(loadAgents(root)));
  console.log("wrote agents/README.md");
}
