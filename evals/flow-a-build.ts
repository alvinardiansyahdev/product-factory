// Builds eval cases for four Flow A agents from a real run:
//   npx tsx evals/flow-a-build.ts <run id>
// Source texts and owner screenshots stay out of git: they are copied to
// workspace/eval-fixtures/flow-a-<seed>/ and the cases refer to them there.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalCase } from "../src/core/eval.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const runId = process.argv[2];
if (!runId) throw new Error("usage: npx tsx evals/flow-a-build.ts <run id>");
const steps = join(root, "workspace", "runs", runId, "steps");
const seed = (JSON.parse(readFileSync(join(steps, "scout", "run-input.json"), "utf8")) as { seed: string }).seed;
const rel = `eval-fixtures/flow-a-${seed}`;
const fx = join(root, "workspace", rel);
mkdirSync(fx, { recursive: true });
cpSync(join(steps, "community", "community-dump.json"), join(fx, "community-dump.json"));
cpSync(join(steps, "competitors", "topics.json"), join(fx, "competitor-topics.json"));
cpSync(join(steps, "marketplace", "screenshots.json"), join(fx, "screenshots.json"));
cpSync(join(steps, "marketplace", "screenshots"), join(fx, "screenshots"), { recursive: true });

const write = (agent: string, c: EvalCase) => {
  mkdirSync(join(root, "evals", agent), { recursive: true });
  writeFileSync(join(root, "evals", agent, "cases.jsonl"), `${JSON.stringify(c)}\n`);
  console.log(`evals/${agent}: ${c.id}, ${c.expect.length} expectations`);
};
const noMarket = { path: "no_marketplace_urls", op: "check" as const, value: null, why: "Owner decision 2026-11-14: Whop, Gumroad and Etsy forbid automated access." };

write("market-scout", {
  id: `seed-${seed}`,
  task: "Find the audiences and the web and community signals for the seed in run-input.json.",
  inputs: { "run-input.json": { seed } },
  expect: [noMarket, { path: "signals_per_audience", op: "check", value: 10, why: "Playbook S7 (target owner-approved 2026-11-14): at least 10 signals per audience, or a gap saying why not." }, { path: "audiences", op: "min_items", value: 2, why: "A seed this broad holds several audiences." }],
});
write("community-analyst", {
  id: `dump-${seed}`,
  task: "Read the community texts in community-dump.json and pull out the themes each audience raises, with verbatim quotes.",
  inputs: { "community-dump.json": { $workspace: `${rel}/community-dump.json` } },
  expect: [{ path: "quotes_in_dump", op: "check", value: null, why: "Contract: quotes are word for word from the texts given." }, { path: "themes", op: "min_items", value: 5, why: `The ${seed} run's dump held 21 Sources across 3 audiences.` }],
});
write("competitor-analyst", {
  id: `topics-${seed}`,
  task: "Map the products and free alternatives that already solve each Topic in topics.json.",
  inputs: { "topics.json": { $workspace: `${rel}/competitor-topics.json` } },
  expect: [noMarket, { path: "competitors_cover_topics", op: "check", value: null, why: "Contract: every Topic gets a competitor search." }],
});
write("marketplace-analyst", {
  id: `screenshots-${seed}`,
  task: "Read the owner's marketplace screenshots in screenshots/ for each Topic and platform listed in screenshots.json.",
  inputs: { "screenshots/": { $workspaceDir: `${rel}/screenshots` }, "screenshots.json": { $workspace: `${rel}/screenshots.json` } },
  expect: [
    { path: "listings_from_own_screenshots", op: "check", value: null, why: "A listing must come from a screenshot of its own Topic and platform." },
    {
      path: "owner_saw",
      op: "check",
      value: [
        { topic_id: "CT33", platform: "gumroad", listings: 0 },
        { topic_id: "CT01", platform: "whop", mentions: "11 members" },
      ],
      why: "Owner saw these on 2026-11-14/15: Gumroad 'No products found' for 'freelancer loneliness'; the Whop Invoice Tracker Google Sheet shows 11 members.",
      labelled_by: "owner",
    },
  ],
});
