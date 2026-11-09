import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { podmanSandbox } from "./sandbox.ts";

// Real Podman. Slow (a few seconds per container) but these are the guarantees ADR 0005 rests on.
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const sandbox = podmanSandbox();

function toolDir(code: string, tests = "import { test } from 'node:test';\ntest('ok', () => {});\n") {
  const dir = mkdtempSync(join(tmpdir(), "pf-tool-"));
  writeFileSync(join(dir, "index.ts"), code);
  writeFileSync(join(dir, "index.test.ts"), tests);
  return dir;
}

function workDir(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "pf-work-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return { workDir: dir, outDir: join(dir, "out") };
}

describe("podman sandbox", { timeout: 180_000 }, () => {
  it("runs a tool against /work and keeps what it writes to /out", async () => {
    const dir = toolDir(`
      import { readFileSync, writeFileSync } from "node:fs";
      export default async function run(input: { file: string }, ctx: { workDir: string; outDir: string }) {
        const words = readFileSync(ctx.workDir + "/" + input.file, "utf8").split(/\\s+/).filter(Boolean).length;
        console.log("this log must not corrupt the result");
        writeFileSync(ctx.outDir + "/count.txt", String(words));
        return { words };
      }`);
    const w = workDir({ "in.txt": "one two three" });
    const r = await sandbox.run(dir, { file: "in.txt" }, { ...w, network: false });
    expect(r).toMatchObject({ ok: true, output: { words: 3 } });
    expect(readFileSync(join(w.outDir, "count.txt"), "utf8")).toBe("3");
  });

  it("denies network, writes to /work, and reads of the host home", async () => {
    const dir = toolDir(`
      import { writeFileSync, existsSync } from "node:fs";
      export default async function run() {
        let net = "open";
        try { await fetch("https://example.com", { signal: AbortSignal.timeout(5000) }); } catch { net = "blocked"; }
        let work = "writable";
        try { writeFileSync("/work/x", "x"); } catch { work = "read-only"; }
        return { net, work, home: existsSync("${process.env.HOME}/.ssh") };
      }`);
    const r = await sandbox.run(dir, null, { ...workDir({}), network: false });
    expect(r).toMatchObject({ ok: true, output: { net: "blocked", work: "read-only", home: false } });
  });

  it("check() reports typecheck and test failures by stage", async () => {
    expect(await sandbox.check(toolDir("export default async () => ({ ok: true });"))).toEqual({ ok: true });
    expect(await sandbox.check(toolDir("const n: number = 'nope'; export default async () => n;"))).toMatchObject({ ok: false, stage: "typecheck" });
    const failing = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('bad', () => assert.equal(1, 2));\n";
    expect(await sandbox.check(toolDir("export default async () => 1;", failing))).toMatchObject({ ok: false, stage: "tests" });
  });

  it("reports a throwing tool as a failure with its stderr", async () => {
    const r = await sandbox.run(toolDir("export default async () => { throw new Error('boom-7'); };"), null, { ...workDir({}), network: false });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/boom-7/) });
  });
});

describe("toolbox MCP server", { timeout: 60_000 }, () => {
  it("speaks MCP over stdio: initialize, tools/list, and an error result for an unknown tool", async () => {
    const root = mkdtempSync(join(tmpdir(), "pf-mcp-"));
    mkdirSync(join(root, "agents", "alpha", "toolbox"), { recursive: true });
    mkdirSync(join(root, "toolbox", "shared"), { recursive: true });
    const child = spawn(join(ROOT, "node_modules", ".bin", "tsx"), [join(ROOT, "src", "toolbox", "mcp-server.ts"), "--root", root, "--agent", "alpha", "--step-dir", root]);
    const replies: Record<number, any> = {};
    let buf = "";
    child.stdout.on("data", (c: Buffer) => {
      buf += c.toString();
      for (const line of buf.split("\n").slice(0, -1)) {
        const msg = JSON.parse(line);
        replies[msg.id] = msg;
      }
      buf = buf.slice(buf.lastIndexOf("\n") + 1);
    });
    const send = (m: object) => child.stdin.write(`${JSON.stringify(m)}\n`);
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "toolbox_search", arguments: { need: "count words" } } });
    send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "toolbox_run", arguments: { tool: "nope", args: {} } } });
    await new Promise<void>((resolve, reject) => {
      const t = setInterval(() => replies[4] && (clearInterval(t), resolve()), 50);
      setTimeout(() => (clearInterval(t), reject(new Error(`no replies: ${JSON.stringify(replies)}`))), 30_000);
    });
    child.kill();
    expect(replies[1].result.serverInfo.name).toBe("toolbox");
    expect(replies[2].result.tools.map((t: { name: string }) => t.name)).toEqual(["toolbox_search", "toolbox_describe", "toolbox_run", "toolbox_propose"]);
    expect(replies[3].result).toEqual({ content: [{ type: "text", text: "[]" }], isError: false });
    expect(replies[4].result).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/no usable tool 'nope'/) }] });
  });
});
