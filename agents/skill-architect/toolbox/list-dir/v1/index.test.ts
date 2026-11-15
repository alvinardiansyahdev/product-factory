import test from "node:test";
import assert from "node:assert";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";

test("lists nested files", async () => {
  const d = mkdtempSync(join(tmpdir(), "ld-"));
  mkdirSync(join(d, "a", "b"), { recursive: true });
  writeFileSync(join(d, "a", "b", "x.md"), "hi");
  const r = await run({ path: "a", root: d }, { workDir: d, outDir: d });
  assert.deepStrictEqual(r.files, [{ path: join("a", "b", "x.md"), size: 2 }]);
});
