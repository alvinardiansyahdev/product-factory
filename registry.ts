// Registry for the production flows in flows/. Each flow root has one; the runner loads
// `<root>/registry.ts`.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Registry } from "./src/core/registry.ts";
import { forgeChecks, forgeScripts } from "./src/forge/flow-s.ts";
import { OUTPUT_SCHEMAS } from "./src/schemas/registry.ts";
import { researchScripts } from "./src/research/flow-a.ts";
import { scoringScripts } from "./src/scoring/topic.ts";

const root = fileURLToPath(new URL(".", import.meta.url));
const workspace = process.env.PF_WORKSPACE ?? join(root, "workspace");

export const registry: Registry = {
  schemas: OUTPUT_SCHEMAS,
  scripts: { ...forgeScripts({ root, workspace }), ...researchScripts({ workspace }), ...scoringScripts },
  checks: { ...forgeChecks },
};
