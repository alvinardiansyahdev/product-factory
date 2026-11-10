// M4 live smoke test with the real keys in .env: npm run spike:sources
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadSourceKeys, sourceHttp } from "../src/sources/config.ts";
import { addPdfUpload, addTranscript, enrichPubmedTypes, fetchFullText, gatherYoutube, searchScholarly } from "../src/sources/gather.ts";
import { getJson, qs } from "../src/sources/http.ts";
import { fromOpenAlex, SCHOLARLY, type ScholarlyDb } from "../src/sources/scholarly.ts";
import { SourceRegistry } from "../src/sources/store.ts";
import { tierFromPubmedTypes } from "../src/sources/tiering.ts";

const keys = loadSourceKeys();
const http = sourceHttp(keys);
const opts = { contactEmail: keys.contactEmail, limit: 10, ...(keys.ncbiKey ? { ncbiKey: keys.ncbiKey } : {}) };
const dir = new URL(`../workspace/spikes/sources-${new Date().toISOString().replace(/[:.]/g, "-")}`, import.meta.url).pathname;
const reg = new SourceRegistry(dir);
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const note = (name: string, detail: string) => console.log(`NOTE  ${name}  (${detail})`);

// 1. Every scholarly database, one shared query.
const query = "burnout among self-employed workers";
const report = await searchScholarly(http, reg, query, opts);
const byDb = (db: string) => reg.list().filter((s) => s.found_via.some((v) => v.startsWith(`${db}:`))).length;
for (const db of Object.keys(SCHOLARLY) as ScholarlyDb[]) {
  const err = report.errors.find((e) => e.db === db);
  if (db === "semanticscholar" && err && !keys.s2Key) note("semanticscholar", `keyless pool refused: ${err.error.slice(0, 60)}; add SEMANTIC_SCHOLAR_API_KEY`);
  else check(`${db} returned sources`, byDb(db) > 0, err ? err.error.slice(0, 100) : `${byDb(db)} sources`);
}
// Top results differ per database, so test merging with one known title asked everywhere.
const probe = reg.list().find((s) => s.found_via[0]!.startsWith("openalex:") && s.ids.doi && s.ids.pmid) ?? reg.list().find((s) => s.ids.doi && s.found_via[0]!.startsWith("pubmed:"));
if (probe) {
  const again = await searchScholarly(http, reg, probe.title, { ...opts, limit: 5, dbs: ["openalex", "pubmed", "europepmc", "crossref"] });
  const merged = reg.get(probe.id)!;
  const dbs = new Set(merged.found_via.map((v) => v.split(":")[0]));
  check("one work found by several databases merged into one Source", dbs.size >= 3, `${probe.id} "${probe.title.slice(0, 50)}" via ${[...dbs].join("+")}; ${again.created} new elsewhere`);
} else check("a probe paper with DOI and PMID exists", false);
const withPmid = reg.list().filter((s) => s.ids.pmid);
check("every Source with a PMID got PubMed publication types", withPmid.every((s) => s.signals.pubmed_types?.length), `${withPmid.length} with PMID`);
const tiers = Object.entries(reg.list().reduce<Record<string, number>>((a, s) => ({ ...a, [s.tier.tier]: (a[s.tier.tier] ?? 0) + 1 }), {}));
note("tiers in this search", tiers.map(([t, n]) => `${t}=${n}`).join(" "));

// 2. Open-access full text through Unpaywall / PMC, then pdftotext.
const oaCandidates = reg.list().filter((s) => s.ids.pmcid || s.open_access_url || s.ids.doi).slice(0, 8);
let fulltext: { id: string; pages: number; origin: string } | undefined;
const tried: string[] = [];
for (const s of oaCandidates) {
  try {
    const r = await fetchFullText(http, reg, s.id, opts);
    fulltext = { id: s.id, ...r };
    break;
  } catch (e) {
    tried.push(`${s.id}: ${(e as Error).message.split("\n")[0]!.slice(0, 80)}`);
  }
}
check("open-access PDF downloaded and split into pages", !!fulltext && fulltext.pages > 0, fulltext ? `${fulltext.id}: ${fulltext.pages} pages from ${new URL(fulltext.origin).host}` : tried.join(" | "));
if (fulltext) check("page text has words", (reg.text(fulltext.id)!.segments[0]!.text.split(/\s+/).length ?? 0) > 50);

// 3. YouTube search, statistics, comments, and a yt-dlp transcript.
if (!keys.youtubeKey) check("YOUTUBE_API_KEY set", false);
else {
  const yt = await gatherYoutube(http, reg, "freelance client scope creep", { key: keys.youtubeKey, limit: 5, comments: 20 });
  const videos = yt.ids.map((id) => reg.get(id)!).filter((s) => s.kind === "video");
  const threads = yt.ids.map((id) => reg.get(id)!).filter((s) => s.kind === "community_post");
  check("YouTube search returned videos with view counts", videos.length > 0 && videos.every((v) => (v.metrics?.views ?? -1) >= 0), `${videos.length} videos`);
  check("YouTube comments stored as T5 community Sources", threads.length > 0 && threads.every((t) => t.tier.tier === "T5" && (reg.text(t.id)?.segments.length ?? 0) > 0), `${threads.length} threads, ${threads.reduce((n, t) => n + (reg.text(t.id)?.segments.length ?? 0), 0)} comments`);
  let transcript: Awaited<ReturnType<typeof addTranscript>> | undefined;
  for (const v of videos) {
    try {
      transcript = await addTranscript(reg, v.ids.youtube!);
      check("yt-dlp transcript merged into the same video Source", transcript.id === v.id && transcript.segments > 0, `${v.id}: ${transcript.segments} segments, ${transcript.automatic ? "automatic" : "uploaded"} captions`);
      break;
    } catch (e) {
      note(`transcript ${v.ids.youtube}`, (e as Error).message.slice(0, 100));
    }
  }
  if (!transcript) check("yt-dlp transcript for at least one video", false);
}

// 4. A local PDF upload.
const up = await addPdfUpload(reg, new URL("../src/sources/fixtures/two-pages.pdf", import.meta.url).pathname, { title: "Smoke upload" });
check("uploaded PDF registered with page text", up.pages === 2);

// 5. Production tiering on the eval's test split: OpenAlex record by PMID -> registry -> PubMed types.
const cases = readFileSync(new URL("../evals/tiering/cases.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l) as { pmid: string; split: string; pubmed_types: string[] })
  .filter((c) => c.split === "test");
const evalReg = new SourceRegistry(join(dir, "tiering-eval"));
for (let i = 0; i < cases.length; i += 50) {
  const batch = cases.slice(i, i + 50);
  const r = await getJson<{ results: Parameters<typeof fromOpenAlex>[0][] }>(
    http,
    `https://api.openalex.org/works?${qs({ filter: `ids.pmid:${batch.map((c) => c.pmid).join("|")}`, per_page: 100, select: "id,ids,title,type,abstract_inverted_index,publication_year,is_retracted", mailto: keys.contactEmail })}`,
  );
  for (const w of r.results) {
    const c = fromOpenAlex(w, "openalex:eval");
    if (c) evalReg.add(c);
  }
}
await enrichPubmedTypes(http, evalReg, opts);
let right = 0;
let seen = 0;
for (const c of cases) {
  const s = evalReg.list().find((x) => x.ids.pmid === c.pmid);
  if (!s) continue;
  seen++;
  if (s.tier.tier === tierFromPubmedTypes(c.pubmed_types)!.tier) right++;
}
check("pipeline tiering vs PubMed PublicationType >= 95% (eval test split, live)", seen > 0 && right / seen >= 0.95, `${right}/${seen} = ${((right / seen) * 100).toFixed(1)}%`);
evalReg.save();
reg.save();

// 6. Nothing secret written to disk.
const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
const leaks = files(dir).filter((f) => {
  const t = readFileSync(f, "utf8");
  return (keys.youtubeKey && t.includes(keys.youtubeKey)) || t.includes(keys.contactEmail);
});
check("no API key or contact email in registry files", leaks.length === 0, leaks.join(", "));

console.log(`\n${failed ? `${failed} FAILED` : "all checks passed"}; registry in ${dir}`);
process.exitCode = failed ? 1 : 0;
