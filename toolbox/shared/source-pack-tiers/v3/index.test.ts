import { test } from "node:test";
import assert from "node:assert";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import run from "./index.ts";
test("lists tiers", async () => {
  const p = join(tmpdir(), "sp-test.json");
  writeFileSync(p, JSON.stringify([{ id: "S1", kind: "paper", title: "A", tier: { tier: "T1" } }]));
  const r = await run({ path: p }, { workDir: tmpdir(), outDir: tmpdir() });
  assert.equal(r.sources[0].tier, "T1");
  assert.equal(r.sources[0].id, "S1");
});
