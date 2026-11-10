// Scores the tier classifier against PubMed ground truth: npm run eval:tiering [-- dev|test|all]
// "fallback" hides PubMed types (what a non-PubMed source gets); "with PubMed" keeps them.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { classifyTier, tierFromPubmedTypes } from "../../src/sources/tiering.ts";

type Case = { pmid: string; stratum: string; split: "dev" | "test"; title: string; abstract?: string; openalex_type?: string; pubmed_types: string[]; expected: string };
const BAR = 0.95;
const which = process.argv[2] ?? "test";
const all = readFileSync(new URL("./cases.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l) as Case)
  // Expected tiers follow the current PubMed mapping, so a mapping fix rescores every case.
  .map((c) => ({ ...c, expected: tierFromPubmedTypes(c.pubmed_types)!.tier }));
const cases = which === "all" ? all : all.filter((c) => c.split === which);

const fallback = (c: Case) => classifyTier({ kind: "paper", title: c.title, ...(c.abstract ? { abstract: c.abstract } : {}), signals: c.openalex_type ? { openalex_type: c.openalex_type } : {} }).tier;
const withPubmed = (c: Case) => classifyTier({ kind: "paper", title: c.title, ...(c.abstract ? { abstract: c.abstract } : {}), signals: { pubmed_types: c.pubmed_types, ...(c.openalex_type ? { openalex_type: c.openalex_type } : {}) } }).tier;

const score = (f: (c: Case) => string) => cases.filter((c) => f(c) === c.expected).length / cases.length;
const fb = score(fallback);
const pm = score(withPubmed);

const strata = [...new Set(cases.map((c) => c.stratum))];
console.log(`split=${which} cases=${cases.length}`);
for (const s of strata) {
  const xs = cases.filter((c) => c.stratum === s);
  const ok = xs.filter((c) => fallback(c) === c.expected).length;
  console.log(`  ${s.padEnd(18)} ${ok}/${xs.length}`);
}
const misses = cases.filter((c) => fallback(c) !== c.expected);
console.log(`\nmisses (${misses.length}):`);
for (const m of misses.slice(0, 60)) console.log(`  ${m.expected}->${fallback(m)} [${m.stratum}] oa=${m.openalex_type} abs=${m.abstract ? m.abstract.length : 0} ${m.title.slice(0, 100)}`);
const stronger = (a: string, b: string) => a < b;
const over = cases.filter((c) => stronger(fallback(c), c.expected)).length;
console.log(`\nover-tiered (fallback stronger than truth): ${over}/${cases.length}`);

const tiers = ["T1", "T2", "T3", "T4", "T5"];
console.log("\nconfusion (rows expected, columns fallback):");
console.log(`      ${tiers.join("  ")}`);
for (const e of tiers) console.log(`  ${e}  ${tiers.map((p) => String(cases.filter((c) => c.expected === e && fallback(c) === p).length).padStart(2)).join("  ")}`);

console.log(`\nfallback accuracy (no PubMed types): ${(fb * 100).toFixed(1)}%  bar ${BAR * 100}%`);
console.log(`with PubMed types:                   ${(pm * 100).toFixed(1)}%`);

mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
writeFileSync(new URL(`./results/${new Date().toISOString().slice(0, 10)}-${which}.json`, import.meta.url), JSON.stringify({ split: which, cases: cases.length, fallback_accuracy: fb, with_pubmed_accuracy: pm, misses: misses.map((m) => ({ pmid: m.pmid, expected: m.expected, got: fallback(m), stratum: m.stratum, title: m.title })) }, null, 2) + "\n");
process.exitCode = fb >= BAR && pm === 1 ? 0 : 1;
