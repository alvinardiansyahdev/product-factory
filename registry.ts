// Registry for the production flows in flows/. Each flow root has one; the runner loads
// `<root>/registry.ts`.
import type { Registry } from "./src/core/registry.ts";
import { OUTPUT_SCHEMAS } from "./src/schemas/registry.ts";

export const registry: Registry = {
  schemas: OUTPUT_SCHEMAS,
  scripts: {},
  checks: {},
};
