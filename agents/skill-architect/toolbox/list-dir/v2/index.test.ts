import test from "node:test";
import assert from "node:assert";
import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as p from "node:path";
import run from "./index.ts";
test("lists", async () => {
  const d = await fs.mkdtemp(p.join(os.tmpdir(), "ld-"));
  await fs.mkdir(p.join(d, "a"));
  await fs.writeFile(p.join(d, "a", "x.md"), "hi");
  const r = await run({ path: d }, { workDir: d, outDir: d });
  assert.equal(r.exists, true);
  assert.deepEqual(r.files, [{ path: p.join("a", "x.md"), size: 2 }]);
  const r2 = await run({ path: p.join(d, "nope") }, { workDir: d, outDir: d });
  assert.equal(r2.exists, false);
});
