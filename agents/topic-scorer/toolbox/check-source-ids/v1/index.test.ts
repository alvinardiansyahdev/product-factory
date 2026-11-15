import { test } from "node:test";
import assert from "node:assert";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";
test("finds and misses", async () => {
  const p = join(tmpdir(), "csi-test.json");
  writeFileSync(p, JSON.stringify([{ id: "S001", kind: "web_page", title: "A", tier: { tier: "T5" } }]));
  const r = await run({ path: p, ids: ["S001", "S999", "S001"] }, { workDir: tmpdir(), outDir: tmpdir() });
  assert.deepEqual(r.missing, ["S999"]);
  assert.equal(r.found.length, 1);
  assert.equal(r.found[0].tier, "T5");
  assert.equal(r.total_in_file, 1);
});
