import { describe, expect, it } from "vitest";
import { AgentContract } from "./agents.ts";
import { agentEnvelope, missingMandatorySteps } from "../schemas/envelope.ts";
import { z } from "zod";

const valid = {
  name: "pain-analyst",
  flow: "A",
  job: "Turns collected signals into evidenced Pain Points.",
  model: "sonnet",
  tools: ["Read"],
  skills: ["pain-framework"],
  inputs: ["signals.json"],
  output_schema: "PainPointList",
  never: ["Invent a source_id."],
};

describe("AgentContract", () => {
  it("accepts a valid contract", () => {
    expect(AgentContract.safeParse(valid).success).toBe(true);
  });

  it.each(["Bash", "Write", "Edit", "Skill", "Agent", "mcp__gmail__send"])("rejects forbidden tool %s", (tool) => {
    expect(AgentContract.safeParse({ ...valid, tools: ["Read", tool] }).success).toBe(false);
  });

  it("requires web_reason when web tools are granted", () => {
    expect(AgentContract.safeParse({ ...valid, tools: ["Read", "WebSearch"] }).success).toBe(false);
    expect(
      AgentContract.safeParse({ ...valid, tools: ["Read", "WebSearch"], web_reason: "Finds complaints on the open web." }).success,
    ).toBe(true);
  });

  it("rejects web_reason without web tools", () => {
    expect(AgentContract.safeParse({ ...valid, web_reason: "Not needed here." }).success).toBe(false);
  });

  it("rejects a job longer than one sentence", () => {
    expect(AgentContract.safeParse({ ...valid, job: "Finds pain. Also scores it." }).success).toBe(false);
  });

  it("rejects unknown fields", () => {
    expect(AgentContract.safeParse({ ...valid, temperature: 0 }).success).toBe(false);
  });
});

describe("agent envelope", () => {
  const envelope = agentEnvelope(z.object({ n: z.number() }));

  it("requires a playbook trace on ok results", () => {
    expect(envelope.safeParse({ status: "ok", playbook_trace: [], result: { n: 1 } }).success).toBe(false);
  });

  it("accepts blocked with a reason", () => {
    expect(envelope.safeParse({ status: "blocked", blocked_reason: "signals.json missing", missing_inputs: ["signals.json"] }).success).toBe(true);
  });

  it("reports mandatory steps that were skipped or absent", () => {
    const trace = [
      { step: "check-inputs", status: "done" as const, evidence_ids: [] },
      { step: "classify", status: "skipped" as const, reason: "no signals", evidence_ids: [] },
    ];
    expect(missingMandatorySteps(trace, ["check-inputs", "classify", "deliver"])).toEqual(["classify", "deliver"]);
  });

  it("counts a step reported with its heading as that step, but not a longer id", () => {
    const trace = [
      { step: "S1. Read each Source for the scope's questions", status: "done" as const, evidence_ids: [] },
      { step: "S10. Something else", status: "done" as const, evidence_ids: [] },
    ];
    expect(missingMandatorySteps(trace, ["S1", "S2"])).toEqual(["S2"]);
  });
});
