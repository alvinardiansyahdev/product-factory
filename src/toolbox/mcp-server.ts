// stdio MCP server exposing one agent's Toolbox. Started by the runner for each agent call:
//   tsx src/toolbox/mcp-server.ts --root <repo> --agent <name> --step-dir <dir>
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { podmanSandbox, type Sandbox } from "./sandbox.ts";
import { createToolbox, type Outcome } from "./service.ts";

const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const schema = { type: "object" };

export const MCP_TOOLS = [
  {
    name: "toolbox_search",
    description: "Find existing Tools for a need, ranked by match score (0-1). Always call this before writing a Tool.",
    inputSchema: obj({ need: { type: "string", description: "What the Tool must do, in plain words." } }, ["need"]),
  },
  {
    name: "toolbox_describe",
    description: "Show a Tool's manifest, status, code, and tests. Use it before running an unfamiliar Tool or modifying one.",
    inputSchema: obj({ tool: { type: "string" }, version: { type: "integer", minimum: 1 } }, ["tool"]),
  },
  {
    name: "toolbox_run",
    description: "Run a Tool in the sandbox. Inside the Tool, your input files are at /work (read-only) and files it writes to /out are kept. Returns the Tool's JSON output.",
    inputSchema: obj({ tool: { type: "string" }, version: { type: "integer", minimum: 1 }, args: { description: "Input matching the Tool's input_schema." } }, ["tool", "args"]),
  },
  {
    name: "toolbox_propose",
    description:
      "Register a new Tool, or a new version of one of your Tools (propose under its existing name to modify it). The code and tests are typechecked and tested in the sandbox first; nothing is registered if they fail. Rejected if an existing Tool already covers the need and why_not_existing is empty.",
    inputSchema: obj(
      {
        tool: { type: "string", description: "kebab-case name" },
        purpose: { type: "string", description: "One sentence: what it does." },
        tags: { type: "array", items: { type: "string" } },
        input_schema: { ...schema, description: "JSON Schema (type object) for args." },
        output_schema: { ...schema, description: "JSON Schema (type object) for the result." },
        network_reason: { type: "string", description: "Only if the Tool needs the internet: why." },
        code: { type: "string", description: "index.ts: `export default async function run(input, ctx: { workDir: string; outDir: string })` returning a JSON-serialisable object." },
        tests: { type: "string", description: "index.test.ts using node:test and node:assert, importing `./index.ts`. Create fixtures under os.tmpdir(); there is no /work during tests." },
        why_not_existing: { type: "string", description: "Why no existing Tool fits. Required when one matches closely." },
      },
      ["tool", "purpose", "input_schema", "output_schema", "code", "tests"],
    ),
  },
];

type Call = { name: string; arguments?: Record<string, unknown> };
type Req = { jsonrpc: "2.0"; id?: number | string; method: string; params?: { protocolVersion?: string } & Partial<Call> };

export async function dispatch(tb: ReturnType<typeof createToolbox>, call: Call): Promise<Outcome<unknown>> {
  const a = call.arguments ?? {};
  const version = typeof a.version === "number" ? a.version : undefined;
  switch (call.name) {
    case "toolbox_search":
      return tb.search(String(a.need ?? ""));
    case "toolbox_describe":
      return tb.describe(String(a.tool ?? ""), version);
    case "toolbox_run":
      return tb.run(String(a.tool ?? ""), a.args, version);
    case "toolbox_propose":
      return tb.propose(a);
    default:
      return { ok: false, error: `unknown tool ${call.name}` };
  }
}

export function serve(opts: { root: string; agent: string; stepDir: string; sandbox?: Sandbox }) {
  const tb = createToolbox({ root: opts.root, agent: opts.agent, stepDir: opts.stepDir, sandbox: opts.sandbox ?? podmanSandbox() });
  const send = (msg: object) => process.stdout.write(`${JSON.stringify(msg)}\n`);
  createInterface({ input: process.stdin }).on("line", async (line) => {
    if (!line.trim()) return;
    const req = JSON.parse(line) as Req;
    if (req.id === undefined) return;
    switch (req.method) {
      case "initialize":
        return send({
          jsonrpc: "2.0",
          id: req.id,
          result: { protocolVersion: req.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "toolbox", version: "1.0.0" } },
        });
      case "tools/list":
        return send({ jsonrpc: "2.0", id: req.id, result: { tools: MCP_TOOLS } });
      case "tools/call": {
        let out: Outcome<unknown>;
        try {
          out = await dispatch(tb, { name: String(req.params?.name), arguments: req.params?.arguments ?? {} });
        } catch (err) {
          out = { ok: false, error: `toolbox internal error: ${(err as Error).message}` };
        }
        const text = out.ok ? JSON.stringify(out.value, null, 2) : out.error;
        return send({ jsonrpc: "2.0", id: req.id, result: { content: [{ type: "text", text }], isError: !out.ok } });
      }
      case "ping":
        return send({ jsonrpc: "2.0", id: req.id, result: {} });
      default:
        return send({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: `unknown method ${req.method}` } });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { root: { type: "string" }, agent: { type: "string" }, "step-dir": { type: "string" } } });
  if (!values.root || !values.agent || !values["step-dir"]) {
    process.stderr.write("usage: mcp-server.ts --root <repo> --agent <name> --step-dir <dir>\n");
    process.exit(2);
  }
  serve({ root: values.root, agent: values.agent, stepDir: values["step-dir"] });
}
