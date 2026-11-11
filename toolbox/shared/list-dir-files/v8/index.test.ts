import { test } from "node:test";
import assert from "node:assert";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";

test("lists files with preview", async () => {
  const d = mkdtempSync(join(tmpdir(), "ldf-"));
  writeFileSync(join(d, "a.txt"), "hello   world");
  writeFileSync(join(d, "b.txt"), "x");
  const r = await run({ dir: d, preview_chars: 5 }, { workDir: "/", outDir: "/" });
  assert.equal(r.files.length, 2);
  assert.equal(r.files[0].name, "a.txt");
  assert.equal(r.files[0].preview, "hello");
  assert.equal(r.files[1].size, 1);
});
