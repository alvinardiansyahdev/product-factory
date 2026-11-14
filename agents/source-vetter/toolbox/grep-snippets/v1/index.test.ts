import { test } from "node:test";
import assert from "node:assert";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";

test("snippets with cap and filter", async () => {
  const d = mkdtempSync(join(tmpdir(), "gs-"));
  writeFileSync(join(d, "a.md"), "xxxx foo yyyy foo zzzz foo");
  writeFileSync(join(d, "b.md"), "nothing here");
  writeFileSync(join(d, "c.md"), "foo");
  const r: any = await run({ dir: d, patterns: ["foo"], window: 2, max_per_file: 2, files: ["a", "b"] }, { workDir: "/", outDir: "/" });
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].file, "a.md");
  assert.equal(r.results[0].snippets.length, 2);
  assert.equal(r.results[0].snippets[0], "x foo y");
});
