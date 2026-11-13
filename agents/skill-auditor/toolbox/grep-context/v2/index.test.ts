import { test } from "node:test";
import assert from "node:assert";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";

test("finds matches with file filter and window", async () => {
  const d = mkdtempSync(join(tmpdir(), "g-"));
  mkdirSync(join(d, "s"));
  writeFileSync(join(d, "s", "a.txt"), "one\nxxxxxxxxxx two foo bar yyyyyyyyyy\nthree");
  writeFileSync(join(d, "s", "b.txt"), "foo");
  const r: any = await run({ dir: "s", patterns: ["foo"], files: ["a.txt"], window: 4 }, { workDir: d, outDir: d });
  assert.equal(r.files.length, 2);
  assert.equal(r.matches.length, 1);
  assert.equal(r.matches[0].text, "two foo bar");
});

test("context mode still works", async () => {
  const d = mkdtempSync(join(tmpdir(), "g-"));
  mkdirSync(join(d, "s"));
  writeFileSync(join(d, "s", "a.txt"), "one\ntwo foo\nthree");
  const r: any = await run({ dir: "s", patterns: ["foo"], context: 1 }, { workDir: d, outDir: d });
  assert.ok(r.matches[0].text.includes("one"));
});
