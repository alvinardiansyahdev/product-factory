import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { rank } from "./search.ts";
import type { Sandbox } from "./sandbox.ts";
import { createToolbox, CANDIDATES_FILE } from "./service.ts";
import { listVersions, privateShelf, rejectVersion, sharedShelf } from "./store.ts";

const wordCount = {
  tool: "word-count",
  purpose: "Count the words in a text file.",
  tags: ["text", "count"],
  input_schema: { type: "object", properties: { file: { type: "string" } }, required: ["file"] },
  output_schema: { type: "object", properties: { words: { type: "number" } }, required: ["words"] },
  code: "export default async () => ({ words: 3 });",
  tests: "import './index.ts';",
};

let root: string;
let stepDir: string;
let checkResult: Awaited<ReturnType<Sandbox["check"]>>;
let runOutput: unknown;
const fakeSandbox: Sandbox = {
  check: async () => checkResult,
  run: async () => ({ ok: true, output: runOutput, ms: 5 }),
};

function makeAgent(name: string) {
  mkdirSync(join(root, "agents", name, "toolbox"), { recursive: true });
  writeFileSync(join(root, "agents", name, "agent.md"), "---\n---\n");
  return createToolbox({ root, agent: name, stepDir, sandbox: fakeSandbox, now: () => new Date("2026-11-10T00:00:00Z") });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "pf-tb-"));
  stepDir = join(root, "step");
  mkdirSync(stepDir);
  mkdirSync(join(root, "toolbox", "shared"), { recursive: true });
  checkResult = { ok: true };
  runOutput = { words: 3 };
});

describe("toolbox", () => {
  it("registers a new tool as v1 draft and finds it by need", async () => {
    const tb = makeAgent("alpha");
    const r = await tb.propose(wordCount);
    expect(r).toMatchObject({ ok: true, value: { registered: "alpha/word-count@v1", status: "draft" } });
    const hits = tb.search("count words in a file");
    expect(hits.ok && hits.value[0]).toMatchObject({ tool: "word-count", shelf: "private", version: 1 });
  });

  it("rejects a near-duplicate under a new name unless why_not_existing explains it", async () => {
    const tb = makeAgent("alpha");
    await tb.propose(wordCount);
    const dup = await tb.propose({ ...wordCount, tool: "count-words" });
    expect(dup.ok).toBe(false);
    expect(!dup.ok && dup.error).toMatch(/word-count.*already covers/);
    const justified = await tb.propose({ ...wordCount, tool: "count-words", why_not_existing: "word-count cannot read PDFs, which this needs." });
    expect(justified).toMatchObject({ ok: true, value: { registered: "alpha/count-words@v1" } });
  });

  it("proposing under an existing name makes v2 based on v1, and run resolves the newest", async () => {
    const tb = makeAgent("alpha");
    await tb.propose(wordCount);
    const v2 = await tb.propose({ ...wordCount, purpose: "Count the words in a text file, ignoring stopwords." });
    expect(v2).toMatchObject({ ok: true, value: { registered: "alpha/word-count@v2" } });
    const d = tb.describe("word-count");
    expect(d.ok && d.value).toMatchObject({ version: 2, based_on: "alpha/word-count@v1" });
    expect(listVersions(privateShelf(root, "alpha")).map((v) => v.manifest.version).sort()).toEqual([1, 2]);
  });

  it("registers nothing when the sandbox check fails", async () => {
    const tb = makeAgent("alpha");
    checkResult = { ok: false, stage: "tests", log: "AssertionError" };
    const r = await tb.propose(wordCount);
    expect(!r.ok && r.error).toMatch(/failed tests.*AssertionError/s);
    expect(listVersions(privateShelf(root, "alpha"))).toEqual([]);
  });

  it("becomes stable after three successful runs and logs tool@version+hash per call", async () => {
    const tb = makeAgent("alpha");
    await tb.propose(wordCount);
    for (let i = 0; i < 3; i++) expect(await tb.run("word-count", { file: "a.txt" })).toEqual({ ok: true, value: { words: 3 } });
    expect(listVersions(privateShelf(root, "alpha"))[0]).toMatchObject({ status: "stable", successes: 3 });
    const calls = readFileSync(join(stepDir, "toolbox-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(calls.filter((c) => c.op === "run")[0]).toMatchObject({ tool: "alpha/word-count@v1", ok: true, hash: expect.stringMatching(/^[0-9a-f]{16}$/) });
  });

  it("validates args and output against the manifest schemas; bad output counts as a failed use", async () => {
    const tb = makeAgent("alpha");
    await tb.propose(wordCount);
    expect(await tb.run("word-count", { path: "a.txt" })).toMatchObject({ ok: false, error: expect.stringMatching(/input_schema/) });
    runOutput = { words: "three" };
    expect(await tb.run("word-count", { file: "a.txt" })).toMatchObject({ ok: false, error: expect.stringMatching(/output_schema/) });
    expect(listVersions(privateShelf(root, "alpha"))[0]).toMatchObject({ status: "draft", successes: 0 });
  });

  it("skips a version the user rejected", async () => {
    const tb = makeAgent("alpha");
    await tb.propose(wordCount);
    await tb.propose({ ...wordCount, purpose: "Count words, broken version." });
    const v2 = listVersions(privateShelf(root, "alpha")).find((v) => v.manifest.version === 2)!;
    rejectVersion(v2, "wrong counts", "2026-11-10");
    const d = tb.describe("word-count");
    expect(d.ok && d.value.version).toBe(1);
  });

  it("keeps toolboxes private and records another agent's matching tool as a promotion candidate", async () => {
    await makeAgent("alpha").propose(wordCount);
    const beta = makeAgent("beta");
    const hits = beta.search("count words in a text file");
    expect(hits.ok && hits.value).toEqual([]);
    const candidates = readFileSync(join(root, ...CANDIDATES_FILE), "utf8");
    expect(JSON.parse(candidates.trim())).toMatchObject({ tool: "alpha/word-count@v1", wanted_by: "beta" });
  });

  it("refuses to modify a shared tool", async () => {
    const shared = sharedShelf(root);
    const alpha = makeAgent("alpha");
    await alpha.propose(wordCount);
    const [v1] = listVersions(privateShelf(root, "alpha"));
    mkdirSync(join(shared.dir, "word-count"), { recursive: true });
    const { cpSync } = await import("node:fs");
    cpSync(v1!.dir, join(shared.dir, "word-count", "v1"), { recursive: true });
    const beta = makeAgent("beta");
    expect(beta.search("count words").ok && beta.search("count words")).toMatchObject({ value: [{ shelf: "shared" }] });
    const r = await beta.propose(wordCount);
    expect(!r.ok && r.error).toMatch(/shared tool/);
  });

  it("gives concurrent proposals distinct versions", async () => {
    const tb = makeAgent("alpha");
    await tb.propose(wordCount);
    const rs = await Promise.all([1, 2, 3].map((i) => tb.propose({ ...wordCount, purpose: `Count the words, variant ${i}.` })));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(listVersions(privateShelf(root, "alpha")).map((v) => v.manifest.version).sort()).toEqual([1, 2, 3, 4]);
    expect(existsSync(join(root, "agents", "alpha", "toolbox", ".staging"))).toBe(true);
  });
});

describe("rank", () => {
  const tool = (name: string, purpose: string) => ({ manifest: { name, purpose, tags: [] as string[], input_schema: {}, output_schema: {} } }) as Parameters<typeof rank>[1][number];
  it("scores in [0,1], best match first, and ignores unrelated tools", () => {
    const ranked = rank("count the words in a text file", [tool("csv-parse", "Parse CSV rows into objects."), tool("word-count", "Count words in a text file.")]);
    expect(ranked.map((m) => m.item.manifest.name)).toEqual(["word-count"]);
    expect(ranked[0]!.score).toBeCloseTo(1);
  });
});
