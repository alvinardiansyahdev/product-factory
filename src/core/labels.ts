import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EvalCase, loadCases, type EvalReport } from "./eval.ts";
import type { AgentEvals } from "../server/api-types.ts";

// The labelling screen's data: every agent's eval cases with their expectations, next to what
// the latest eval run observed. The owner's labels are written back into cases.jsonl.

const AGENT = /^[a-z][a-z0-9-]*$/;

function latestReport(root: string, agent: string): { file: string; report: EvalReport } | undefined {
  const dir = join(root, "evals", agent, "results");
  if (!existsSync(dir)) return undefined;
  const reports = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({ file: f, report: JSON.parse(readFileSync(join(dir, f), "utf8")) as EvalReport }))
    .filter((r) => Array.isArray(r.report.runs))
    .sort((a, b) => b.report.started_at.localeCompare(a.report.started_at));
  return reports[0];
}

export function evalsView(root: string): AgentEvals[] {
  const dir = join(root, "evals");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    // Only agent evals; other folders (e.g. evals/tiering) hold script evals in their own format.
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "cases.jsonl")) && existsSync(join(root, "agents", d.name, "agent.md")))
    .map((d) => d.name)
    .sort()
    .map((agent) => {
      const latest = latestReport(root, agent);
      const cases = loadCases(root, agent).map((c) => {
        const run = latest?.report.runs.find((r) => r.case_id === c.id);
        return {
          id: c.id,
          task: c.task,
          ...(c.brief ? { brief: c.brief } : {}),
          inputs: Object.keys(c.inputs),
          ...(run ? { last_pass: run.pass } : {}),
          expectations: c.expect.map((e, index) => {
            const prefix = e.op === "check" ? `${e.path}:` : `${e.path} `;
            return {
              index,
              path: e.path,
              op: e.op,
              value: e.value,
              why: e.why,
              ...(e.choices ? { choices: e.choices } : {}),
              ...(e.labelled_by ? { labelled_by: e.labelled_by } : {}),
              ...(run?.observed?.[index] ? { observed: run.observed[index] } : {}),
              ...(run ? { failures: run.failures.filter((f) => f.startsWith(prefix)) } : {}),
            };
          }),
        };
      });
      return {
        agent,
        cases,
        ...(latest ? { latest: { file: latest.file, model: latest.report.model, started_at: latest.report.started_at, pass_rate: latest.report.pass_rate, runs: latest.report.runs.length } } : {}),
      };
    });
}

// Replaces one expectation's value (and reason) and marks it as the owner's label.
export function setLabel(root: string, l: { agent: string; case_id: string; index: number; value: unknown; why: string }): void {
  if (!AGENT.test(l.agent)) throw new Error(`invalid agent '${l.agent}'`);
  const file = join(root, "evals", l.agent, "cases.jsonl");
  const cases = loadCases(root, l.agent);
  const c = cases.find((x) => x.id === l.case_id);
  if (!c) throw new Error(`no case ${l.case_id} for ${l.agent}`);
  const e = c.expect[l.index];
  if (!e) throw new Error(`case ${l.case_id} has no expectation ${l.index}`);
  if (e.op === "check") throw new Error("named checks have no value to label");
  if (e.choices && !e.choices.some((c) => JSON.stringify(c) === JSON.stringify(l.value))) throw new Error(`${JSON.stringify(l.value)} is not one of the choices`);
  c.expect[l.index] = { ...e, value: l.value, why: l.why.trim() || e.why, labelled_by: "owner" };
  EvalCase.parse(c);
  writeFileSync(`${file}.tmp`, cases.map((x) => JSON.stringify(x)).join("\n") + "\n");
  renameSync(`${file}.tmp`, file);
}
