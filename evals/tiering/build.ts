// Builds the tiering eval set from live PubMed + OpenAlex: npm run eval:tiering:build
// Ground truth is the tier PubMed's curated PublicationType gives. Each case also stores what
// a non-PubMed database shows (OpenAlex type and title), which is what the fallback classifier
// must tier correctly. Cases are split dev/test by a hash of the PMID; tune rules on dev only.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { loadSourceKeys, sourceHttp } from "../../src/sources/config.ts";
import { getJson, qs } from "../../src/sources/http.ts";
import { fromOpenAlex, pubmedSummaries } from "../../src/sources/scholarly.ts";
import { tierFromPubmedTypes } from "../../src/sources/tiering.ts";

const PER_STRATUM = 30;
const RANGE = "2012:2025[dp] AND english[la]";
const STRATA: Record<string, string> = {
  "systematic-review": '"systematic review"[pt]',
  "meta-analysis": '"meta-analysis"[pt]',
  guideline: '("practice guideline"[pt] OR "guideline"[pt])',
  rct: '"randomized controlled trial"[pt] NOT "systematic review"[pt] NOT "meta-analysis"[pt]',
  observational: '"observational study"[pt] NOT "randomized controlled trial"[pt]',
  "plain-article": '"journal article"[pt] NOT ("review"[pt] OR "clinical trial"[pt] OR "observational study"[pt] OR "case reports"[pt] OR "comparative study"[pt] OR "meta-analysis"[pt] OR "guideline"[pt] OR "practice guideline"[pt] OR "editorial"[pt] OR "letter"[pt] OR "comment"[pt])',
  "narrative-review": '"review"[pt] NOT "systematic review"[pt] NOT "meta-analysis"[pt] NOT "guideline"[pt] NOT "practice guideline"[pt]',
  "case-report": '"case reports"[pt]',
  editorial: '"editorial"[pt]',
  letter: '("letter"[pt] OR "comment"[pt]) NOT "randomized controlled trial"[pt]',
  protocol: '"clinical trial protocol"[pt]',
  "clinical-trial": '"clinical trial"[pt] NOT "randomized controlled trial"[pt]',
};

const keys = loadSourceKeys();
const http = sourceHttp(keys);
const o = { contactEmail: keys.contactEmail, ...(keys.ncbiKey ? { ncbiKey: keys.ncbiKey } : {}) };
const ncbi = { tool: "product-factory", email: keys.contactEmail, api_key: keys.ncbiKey };

// Deterministic offsets so a rebuild samples the same region of each stratum.
const offset = (stratum: string, count: number) => Number.parseInt(createHash("sha256").update(stratum).digest("hex").slice(0, 8), 16) % Math.max(1, Math.min(count, 9000) - PER_STRATUM * 3);

type Case = { pmid: string; stratum: string; split: "dev" | "test"; title: string; abstract?: string; openalex_type?: string; pubmed_types: string[]; expected: string };
const cases: Case[] = [];

for (const [stratum, filter] of Object.entries(STRATA)) {
  const term = `${filter} AND ${RANGE}`;
  const first = await getJson<{ esearchresult: { count: string } }>(http, `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${qs({ db: "pubmed", term, retmode: "json", retmax: 0, ...ncbi })}`);
  const count = Number(first.esearchresult.count);
  const page = await getJson<{ esearchresult: { idlist: string[] } }>(
    http,
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${qs({ db: "pubmed", term, retmode: "json", retmax: PER_STRATUM * 3, retstart: offset(stratum, count), ...ncbi })}`,
  );
  // Take every third id to spread the sample.
  const pmids = page.esearchresult.idlist.filter((_, i) => i % 3 === 0).slice(0, PER_STRATUM);
  const summaries = await pubmedSummaries(http, pmids, o);
  const oa = await getJson<{ results: Parameters<typeof fromOpenAlex>[0][] }>(
    http,
    `https://api.openalex.org/works?${qs({ filter: `ids.pmid:${pmids.join("|")}`, per_page: 100, select: "id,ids,title,type,abstract_inverted_index", mailto: keys.contactEmail })}`,
  );
  // Parsed the way production parses OpenAlex, so the eval sees what the registry would.
  const byPmid = new Map(oa.results.flatMap((w) => fromOpenAlex(w, "eval") ?? []).map((c) => [c.ids.pmid, c]));
  let kept = 0;
  for (const s of summaries) {
    const truth = tierFromPubmedTypes(s.pubtype ?? []);
    const w = byPmid.get(s.uid);
    if (!truth || truth.exclude || !w) continue;
    const split = Number.parseInt(createHash("sha256").update(s.uid).digest("hex").slice(0, 2), 16) % 2 === 0 ? "dev" : "test";
    cases.push({ pmid: s.uid, stratum, split, title: w.title, ...(w.abstract ? { abstract: w.abstract.slice(0, 1200) } : {}), ...(w.signals.openalex_type ? { openalex_type: w.signals.openalex_type } : {}), pubmed_types: s.pubtype ?? [], expected: truth.tier });
    kept++;
  }
  console.log(`${stratum}: ${count} in PubMed, kept ${kept}`);
}

const file = new URL("./cases.jsonl", import.meta.url).pathname;
writeFileSync(file, cases.map((c) => JSON.stringify(c)).join("\n") + "\n");
console.log(`${cases.length} cases (${cases.filter((c) => c.split === "dev").length} dev, ${cases.filter((c) => c.split === "test").length} test) -> ${file}`);
