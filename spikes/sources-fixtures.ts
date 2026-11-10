// Records real API responses (trimmed) into src/sources/fixtures/ for the parser tests.
// Rerun when an API changes shape: npm run sources:fixtures
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadSourceKeys } from "../src/sources/config.ts";
import { createHttp, getJson, qs } from "../src/sources/http.ts";
import { S2_FIELDS } from "../src/sources/scholarly.ts";

const out = new URL("../src/sources/fixtures/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const keys = loadSourceKeys();
const http = createHttp({ userAgent: `product-factory/0.1 (mailto:${keys.contactEmail})` });
const mail = keys.contactEmail;
const q = "self-employed burnout";
const save = (name: string, data: unknown) => {
  writeFileSync(join(out, name), `${JSON.stringify(data, null, 1)}\n`);
  console.log("saved", name);
};
type Any = Record<string, any>;

const oa = await getJson<Any>(http, `https://api.openalex.org/works?${qs({ search: q, per_page: 3, mailto: mail })}`);
save("openalex.json", { results: oa.results });

const es = await getJson<Any>(http, `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${qs({ db: "pubmed", term: q, retmode: "json", retmax: 3, tool: "product-factory", email: mail })}`);
save("pubmed-esearch.json", es);
// One record per design, so the parser test sees real publication-type lists.
const sm = await getJson<Any>(http, `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${qs({ db: "pubmed", id: es.esearchresult.idlist.join(","), retmode: "json", tool: "product-factory", email: mail })}`);
save("pubmed-esummary.json", sm);

const ep = await getJson<Any>(http, `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${qs({ query: q, format: "json", resultType: "core", pageSize: 3 })}`);
save("europepmc.json", { resultList: { result: ep.resultList.result.map((r: Any) => ({ ...r, fullTextIdList: undefined, meshHeadingList: undefined, keywordList: undefined, chemicalList: undefined, grantsList: undefined })) } });

// The keyless Semantic Scholar pool is shared by everyone and often refuses; skip, don't fail.
try {
  const s2http = createHttp({ userAgent: "product-factory/0.1", retries: 3, ...(keys.s2Key ? { hostHeaders: { "api.semanticscholar.org": { "x-api-key": keys.s2Key } } } : {}) });
  const s2 = await getJson<Any>(s2http, `https://api.semanticscholar.org/graph/v1/paper/search?${qs({ query: q, limit: 3, fields: S2_FIELDS })}`);
  save("semanticscholar.json", { data: s2.data });
} catch (e) {
  console.log("SKIPPED semanticscholar.json:", (e as Error).message.slice(0, 80));
}

const cr = await getJson<Any>(http, `https://api.crossref.org/works?${qs({ query: q, rows: 3, mailto: mail, select: "DOI,title,author,issued,type,container-title,abstract,is-referenced-by-count,URL" })}`);
save("crossref.json", { message: { items: cr.message.items } });

const up = await getJson<Any>(http, `https://api.unpaywall.org/v2/10.1371/journal.pone.0213946?${qs({ email: mail })}`);
save("unpaywall.json", { is_oa: up.is_oa, best_oa_location: up.best_oa_location, oa_locations: up.oa_locations?.slice(0, 2) });

if (keys.youtubeKey) {
  const ys = await getJson<Any>(http, `https://www.googleapis.com/youtube/v3/search?${qs({ part: "snippet", type: "video", q: "freelance scope creep", maxResults: 3, key: keys.youtubeKey })}`);
  save("youtube-search.json", { items: ys.items });
  const ids = ys.items.map((i: Any) => i.id.videoId).join(",");
  const yv = await getJson<Any>(http, `https://www.googleapis.com/youtube/v3/videos?${qs({ part: "snippet,statistics,contentDetails", id: ids, key: keys.youtubeKey })}`);
  save("youtube-videos.json", { items: yv.items.map((v: Any) => ({ ...v, snippet: { ...v.snippet, thumbnails: undefined, localized: undefined } })) });
  const yc = await getJson<Any>(http, `https://www.googleapis.com/youtube/v3/commentThreads?${qs({ part: "snippet", videoId: ys.items[0].id.videoId, order: "relevance", textFormat: "plainText", maxResults: 3, key: keys.youtubeKey })}`);
  save("youtube-comments.json", { items: yc.items });
}

// A real automatic-caption file, first 120 cues, from a public talk.
const tmp = join(out, ".vtt-tmp");
mkdirSync(tmp, { recursive: true });
execFileSync("yt-dlp", ["--js-runtimes", `deno:${process.env.HOME}/.local/share/uv/tools/yt-dlp/bin/deno`, "--skip-download", "--write-auto-subs", "--sub-langs", "en-orig,en", "--sub-format", "vtt", "--no-warnings", "-o", join(tmp, "%(id)s.%(ext)s"), "https://www.youtube.com/watch?v=arj7oStGLkU"], { stdio: "inherit" });
const vtt = readdirSync(tmp).find((f) => f.endsWith(".vtt"))!;
const blocks = readFileSync(join(tmp, vtt), "utf8").split(/\n\n+/);
writeFileSync(join(out, "auto-captions.vtt"), `${blocks.slice(0, 121).join("\n\n")}\n`);
rmSync(tmp, { recursive: true, force: true });
console.log("saved auto-captions.vtt");
