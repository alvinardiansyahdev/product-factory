// Runs one Tool call inside the container: input JSON on stdin, result on stdout as a single
// line prefixed with RESULT_MARKER. Anything the Tool logs goes to stderr so it cannot be
// mistaken for the result.
import { readFileSync } from "node:fs";

const RESULT_MARKER = "__PF_TOOL_RESULT__";

console.log = console.error;
console.info = console.error;

const input = JSON.parse(readFileSync(0, "utf8") || "null");
const mod = await import("/tool/index.ts");
if (typeof mod.default !== "function") {
  process.stderr.write("index.ts has no default export function\n");
  process.exit(2);
}
const output = await mod.default(input, { workDir: "/work", outDir: "/out" });
process.stdout.write(`${RESULT_MARKER}${JSON.stringify(output ?? null)}\n`);
