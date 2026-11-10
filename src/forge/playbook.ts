import type { Agent, Skill } from "../core/agents.ts";
import { parseRules } from "./skillpack.ts";

export type PlaybookStep = { id: string; title: string; uses: { skill: string; rule: string }[]; house: boolean };

// Procedure steps are `### S<n>. Title` with a `Uses:` line naming the Skill rules the step
// applies (`source-vetting R3, R4; evidence-tiers R12`) or `[HOUSE]`.
export function parsePlaybookSteps(body: string): PlaybookStep[] {
  const section = /^## Procedure\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(body)?.[1] ?? "";
  const steps: PlaybookStep[] = [];
  for (const m of section.matchAll(/^### (S\d+)\.\s+(.+)$([\s\S]*?)(?=^### |(?![\s\S]))/gm)) {
    const line = /^Uses:\s*(.+)$/m.exec(m[3]!)?.[1] ?? "";
    const uses = line
      .split(";")
      .flatMap((part) => {
        const g = /^\s*([a-z][a-z0-9-]*)\s+(.+)$/.exec(part.replace(/\[HOUSE\]/g, "").trim());
        return g ? [...g[2]!.matchAll(/\bR\d+\b/g)].map((r) => ({ skill: g[1]!, rule: r[0] })) : [];
      });
    steps.push({ id: m[1]!, title: m[2]!.trim(), uses, house: line.includes("[HOUSE]") });
  }
  return steps;
}

// A non-stub Playbook is traced through its Skills: every step cites rules of Skills the agent
// owns (each rule is itself traced to quotes), or is tagged [HOUSE].
export function checkPlaybook(agent: Agent, skills: Map<string, Skill>): string[] {
  if (agent.playbook.front.status === "stub") return [];
  const problems: string[] = [];
  const steps = parsePlaybookSteps(agent.playbook.body);
  if (!steps.length) problems.push("no steps under '## Procedure' (### S1. Title ... Uses: <skill> R1)");
  const ruleIds = new Map([...skills].map(([name, s]) => [name, new Set(parseRules(s.body).map((r) => r.id))]));
  for (const s of steps) {
    if (!s.uses.length && !s.house) problems.push(`${s.id}: needs a 'Uses:' line citing Skill rules or [HOUSE]`);
    for (const u of s.uses) {
      if (!agent.contract.skills.includes(u.skill)) problems.push(`${s.id}: cites ${u.skill}, which ${agent.contract.name} does not own`);
      else if (!ruleIds.get(u.skill)?.has(u.rule)) problems.push(`${s.id}: ${u.skill} has no rule ${u.rule}`);
    }
  }
  const ids = new Set(steps.map((s) => s.id));
  for (const m of agent.playbook.front.mandatory_steps) if (!ids.has(m)) problems.push(`mandatory step ${m} is not a Procedure step`);
  return problems;
}
