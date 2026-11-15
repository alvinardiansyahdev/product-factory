import { test } from "node:test";
import assert from "node:assert";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";

test("finds matches", async () => {
  const d = mkdtempSync(join(tmpdir(), "g-"));
  mkdirSync(join(d, "s"));
  writeFileSync(join(d, "s", "a.txt"), "one\ntwo foo\nthree");
  const r: any = await run({ dir: "s", patterns: ["foo"], context: 1 }, { workDir: d, outDir: d });
  assert.equal(r.files.length, 1);
  assert.equal(r.matches.length, 1);
  assert.ok(r.matches[0].text.includes("one"));
});
