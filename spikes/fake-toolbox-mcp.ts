// Minimal stdio MCP server standing in for the real toolbox server (M2) during the isolation
// spike. Exposes one tool, `ping`, so the spike can prove only this server is visible.
import { createInterface } from "node:readline";

type Request = { jsonrpc: "2.0"; id?: number | string; method: string; params?: { protocolVersion?: string } };

const send = (msg: object) => process.stdout.write(`${JSON.stringify(msg)}\n`);

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const req = JSON.parse(line) as Request;
  if (req.id === undefined) return; // notification
  switch (req.method) {
    case "initialize":
      send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          protocolVersion: req.params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "toolbox", version: "0.0.0-spike" },
        },
      });
      return;
    case "tools/list":
      send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          tools: [
            {
              name: "ping",
              description: "Returns the toolbox canary string.",
              inputSchema: { type: "object", properties: {}, additionalProperties: false },
            },
          ],
        },
      });
      return;
    case "tools/call":
      send({ jsonrpc: "2.0", id: req.id, result: { content: [{ type: "text", text: "TOOLBOX_PONG_7f3a" }] } });
      return;
    default:
      send({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: `unknown method ${req.method}` } });
  }
});
