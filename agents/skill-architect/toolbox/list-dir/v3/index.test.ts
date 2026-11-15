import { test } from "node:test";
import assert from "node:assert";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";

test("lists nested files", async () => {
  const d = mkdtempSync(join(tmpdir(), "ld-"));
  mkdirSync(join(d, "a"));
  writeFileSync(join(d, "a", "x.md"), "hi");
  writeFileSync(join(d, "y.json"), "{}");
  const r = await run({ path: "." }, { workDir: d, outDir: d });
  assert.deepStrictEqual(r.files.map((f: any) => f.path), ["a/x.md", "y.json"]);
});

test("missing dir reports error", async () => {
  const d = mkdtempSync(join(tmpdir(), "ld-"));
  const r = await run({ path: "nope" }, { workDir: d, outDir: d });
  assert.ok(r.error);
});
