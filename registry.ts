// Registry for the production flows in flows/. Each flow root has one; the runner loads
// `<root>/registry.ts`.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Registry } from "./src/core/registry.ts";
import { claudeInvoker } from "./src/core/agent-call.ts";
import { runEval } from "./src/core/eval.ts";
import { EVAL_CHECKS } from "./src/product/evals.ts";
import { forgeInputResolver } from "./src/forge/evals.ts";
import { forgeChecks, forgeScripts } from "./src/forge/flow-s.ts";
import { OUTPUT_SCHEMAS } from "./src/schemas/registry.ts";
import { researchScripts } from "./src/research/flow-a.ts";
import { scoringScripts } from "./src/scoring/topic.ts";
import { blueprintChecks, flowBScripts } from "./src/product/flow-b.ts";
import { flowCChecks, flowCScripts } from "./src/product/flow-c.ts";

const root = fileURLToPath(new URL(".", import.meta.url));
const workspace = process.env.PF_WORKSPACE ?? join(root, "workspace");

export const registry: Registry = {
  schemas: OUTPUT_SCHEMAS,
  scripts: {
    ...forgeScripts({
      root,
      workspace,
      evalAgent: (agent, skills) =>
        runEval(agent, { root, workspace, invokeAgent: claudeInvoker, schemas: OUTPUT_SCHEMAS, resolveInput: forgeInputResolver(root, workspace), checks: EVAL_CHECKS }, { skills }),
    }),
    ...researchScripts({ workspace }),
    ...scoringScripts,
    ...flowBScripts({ workspace }),
    ...flowCScripts({ workspace }),
  },
  checks: { ...forgeChecks, ...blueprintChecks, ...flowCChecks },
};
