import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadAgents, loadSkills, PLAYBOOK_HEADINGS } from "./agents.ts";
import { OUTPUT_SCHEMAS } from "../schemas/registry.ts";
import { renderAgentsReadme } from "./agents-readme.ts";
import { checkSourcingBar, loadArtifact, renderTrace } from "../forge/lint.ts";
import { checkPlaybook } from "../forge/playbook.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const agents = loadAgents(root);
const skills = loadSkills(root);

describe("agent contracts", () => {
  it("loads every agent folder with a valid contract and playbook", () => {
    expect(agents.length).toBeGreaterThan(0);
  });

  it("has unique agent names", () => {
    const names = agents.map((a) => a.contract.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(agents.map((a) => [a.contract.name, a] as const))("%s: every skill exists", (_, agent) => {
    const missing = agent.contract.skills.filter((s) => !skills.has(s));
    expect(missing).toEqual([]);
  });

  // Inputs arrive as files in the step dir; without Read an agent cannot see them.
  it.each(agents.map((a) => [a.contract.name, a] as const))("%s: can read its input files", (_, agent) => {
    expect(agent.contract.tools).toContain("Read");
  });

  it.each(agents.map((a) => [a.contract.name, a] as const))("%s: output schema is registered", (_, agent) => {
    expect(Object.hasOwn(OUTPUT_SCHEMAS, agent.contract.output_schema)).toBe(true);
  });

  it.each(agents.map((a) => [a.contract.name, a] as const))("%s: has a toolbox folder", (_, agent) => {
    expect(existsSync(join(agent.dir, "toolbox"))).toBe(true);
  });

  it.each(agents.map((a) => [a.contract.name, a] as const))("%s: playbook has every fixed section", (_, agent) => {
    const headings = [...agent.playbook.body.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(headings).toEqual([...PLAYBOOK_HEADINGS]);
  });

  it.each(agents.map((a) => [a.contract.name, a] as const))("%s: non-stub playbook declares mandatory steps", (_, agent) => {
    if (agent.playbook.front.status !== "stub") {
      expect(agent.playbook.front.mandatory_steps.length).toBeGreaterThan(0);
    }
  });

  it.each(agents.map((a) => [a.contract.name, a] as const))("%s: non-stub playbook steps are traced to owned Skill rules", (_, agent) => {
    expect(checkPlaybook(agent, skills)).toEqual([]);
  });
});

describe("skills", () => {
  it("every skill has at least one owning agent", () => {
    const owned = new Set(agents.flatMap((a) => a.contract.skills));
    const orphans = [...skills.keys()].filter((s) => !owned.has(s));
    expect(orphans).toEqual([]);
  });

  it.each([...skills.values()].map((s) => [s.front.name, s] as const))("%s: has trace.md and source-pack.json", (_, skill) => {
    expect(existsSync(join(skill.dir, "trace.md"))).toBe(true);
    const pack: unknown = JSON.parse(readFileSync(join(skill.dir, "source-pack.json"), "utf8"));
    expect(Array.isArray(pack)).toBe(true);
  });
});

describe("sourcing bar (non-stub skills)", () => {
  const built = [...skills.values()].filter((s) => s.front.status !== "stub");
  it("a skill with rules is not left marked stub (so the bar applies to it)", () => {
    const unmarked = [...skills.values()].filter((s) => s.front.status === "stub" && loadArtifact(s).rules.length > 0).map((s) => s.front.name);
    expect(unmarked).toEqual([]);
  });
  it.each(built.map((s) => [s.front.name, s] as const))("%s: meets the bar (pf forge lint)", (_, skill) => {
    expect(checkSourcingBar(loadArtifact(skill)).problems).toEqual([]);
  });
  it.each(built.map((s) => [s.front.name, s] as const))("%s: trace.md is current (pf forge trace)", (_, skill) => {
    expect(readFileSync(join(skill.dir, "trace.md"), "utf8")).toBe(renderTrace(loadArtifact(skill)));
  });
});

describe("agents/README.md", () => {
  it("is up to date with the contracts (run `npm run agents:readme`)", () => {
    const current = readFileSync(join(root, "agents", "README.md"), "utf8");
    expect(current).toBe(renderAgentsReadme(agents));
  });
});
