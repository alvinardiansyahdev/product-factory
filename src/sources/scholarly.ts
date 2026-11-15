import { getJson, qs, type Http } from "./http.ts";
import type { SourceCandidate } from "./model.ts";

export type ScholarlyOptions = { limit?: number; contactEmail: string; ncbiKey?: string };

export const normDoi = (d?: string | null) => d?.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:/i, "").toLowerCase() || undefined;
const lastSegment = (u?: string | null) => u?.replace(/\/+$/, "").split("/").pop() || undefined;
const stripTags = (s?: string | null) => s?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || undefined;
const year = (y: unknown) => {
  const n = typeof y === "number" ? y : Number.parseInt(String(y ?? ""), 10);
  return Number.isFinite(n) && n > 1000 ? n : undefined;
};
const defined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

// --- OpenAlex -------------------------------------------------------------------------
type OAWork = {
  id: string;
  doi?: string | null;
  title?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
  type?: string | null;
  is_retracted?: boolean;
  cited_by_count?: number;
  ids?: { pmid?: string; pmcid?: string };
  authorships?: { author: { display_name: string } }[];
  primary_location?: { source?: { display_name?: string } | null } | null;
  open_access?: { oa_url?: string | null };
  abstract_inverted_index?: Record<string, number[]> | null;
};

function invertedToText(idx?: Record<string, number[]> | null): string | undefined {
  if (!idx) return undefined;
  const words: string[] = [];
  for (const [w, positions] of Object.entries(idx)) for (const p of positions) words[p] = w;
  return words.join(" ").trim() || undefined;
}

export function fromOpenAlex(w: OAWork, via: string): SourceCandidate | undefined {
  const title = stripTags(w.title ?? w.display_name);
  if (!title) return undefined;
  return defined({
    kind: "paper" as const,
    title,
    ids: defined({ openalex: lastSegment(w.id), doi: normDoi(w.doi), pmid: lastSegment(w.ids?.pmid), pmcid: lastSegment(w.ids?.pmcid)?.replace(/^(?!PMC)/, "PMC") }),
    authors: (w.authorships ?? []).map((a) => a.author.display_name),
    year: year(w.publication_year),
    venue: w.primary_location?.source?.display_name ?? undefined,
    abstract: invertedToText(w.abstract_inverted_index),
    signals: defined({ openalex_type: w.type ?? undefined, retracted: w.is_retracted || undefined }),
    open_access_url: w.open_access?.oa_url ?? undefined,
    metrics: defined({ citations: w.cited_by_count }),
    found_via: via,
  });
}

// OpenAlex's default (stemmed) search refuses wildcards, so "e-book*" becomes "e-book".
export const openAlexQuery = (query: string) => query.replace(/(\w)[*?]/g, "$1");

export async function searchOpenAlex(http: Http, query: string, o: ScholarlyOptions): Promise<SourceCandidate[]> {
  const url = `https://api.openalex.org/works?${qs({ search: openAlexQuery(query), per_page: o.limit ?? 25, mailto: o.contactEmail })}`;
  const r = await getJson<{ results: OAWork[] }>(http, url);
  return r.results.flatMap((w) => fromOpenAlex(w, `openalex:${query}`) ?? []);
}

// --- PubMed (NCBI E-utilities) --------------------------------------------------------
type PMSummary = {
  uid: string;
  title: string;
  pubdate?: string;
  fulljournalname?: string;
  source?: string;
  authors?: { name: string }[];
  pubtype?: string[];
  articleids?: { idtype: string; value: string }[];
};

const ncbi = (o: ScholarlyOptions) => ({ tool: "product-factory", email: o.contactEmail, api_key: o.ncbiKey });

export function fromPubmed(s: PMSummary, via: string): SourceCandidate | undefined {
  const title = stripTags(s.title)?.replace(/\.$/, "");
  if (!title) return undefined;
  const id = (t: string) => s.articleids?.find((a) => a.idtype === t)?.value;
  return defined({
    kind: "paper" as const,
    title,
    ids: defined({ pmid: s.uid, doi: normDoi(id("doi")), pmcid: id("pmc") }),
    authors: (s.authors ?? []).map((a) => a.name),
    year: year(s.pubdate?.slice(0, 4)),
    venue: s.fulljournalname ?? s.source,
    signals: defined({ pubmed_types: s.pubtype }),
    found_via: via,
  });
}

export async function pubmedSummaries(http: Http, pmids: readonly string[], o: ScholarlyOptions): Promise<PMSummary[]> {
  const out: PMSummary[] = [];
  for (let i = 0; i < pmids.length; i += 200) {
    const ids = pmids.slice(i, i + 200);
    const url = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${qs({ db: "pubmed", id: ids.join(","), retmode: "json", ...ncbi(o) })}`;
    const r = await getJson<{ result?: Record<string, PMSummary | string[]> & { uids?: string[] } }>(http, url);
    for (const uid of r.result?.uids ?? []) {
      const s = r.result?.[uid];
      if (s && !Array.isArray(s)) out.push(s);
    }
  }
  return out;
}

export async function pubmedSearchIds(http: Http, term: string, o: ScholarlyOptions): Promise<string[]> {
  const url = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${qs({ db: "pubmed", term, retmode: "json", retmax: o.limit ?? 25, sort: "relevance", ...ncbi(o) })}`;
  const r = await getJson<{ esearchresult: { idlist: string[] } }>(http, url);
  return r.esearchresult.idlist;
}

export async function searchPubmed(http: Http, query: string, o: ScholarlyOptions): Promise<SourceCandidate[]> {
  const ids = await pubmedSearchIds(http, query, o);
  if (!ids.length) return [];
  return (await pubmedSummaries(http, ids, o)).flatMap((s) => fromPubmed(s, `pubmed:${query}`) ?? []);
}

// --- Europe PMC -----------------------------------------------------------------------
type EPMCResult = {
  source?: string;
  pmid?: string;
  pmcid?: string;
  doi?: string;
  title?: string;
  authorString?: string;
  pubYear?: string;
  journalInfo?: { journal?: { title?: string } };
  pubTypeList?: { pubType?: string[] };
  abstractText?: string;
  citedByCount?: number;
  fullTextUrlList?: { fullTextUrl?: { availability?: string; documentStyle?: string; url: string }[] };
};

export function fromEuropePmc(r: EPMCResult, via: string): SourceCandidate | undefined {
  const title = stripTags(r.title)?.replace(/\.$/, "");
  if (!title) return undefined;
  // Only MEDLINE records ("MED") carry curated PubMed types; PMC-only records carry JATS labels.
  const fromPubmedIndex = r.source === "MED";
  const pdf = r.fullTextUrlList?.fullTextUrl?.find((f) => f.documentStyle === "pdf" && /open access|free/i.test(f.availability ?? ""));
  return defined({
    kind: "paper" as const,
    title,
    ids: defined({ pmid: r.pmid, pmcid: r.pmcid, doi: normDoi(r.doi) }),
    authors: (r.authorString ?? "").replace(/\.$/, "").split(/,\s*/).filter(Boolean),
    year: year(r.pubYear),
    venue: r.journalInfo?.journal?.title,
    abstract: stripTags(r.abstractText),
    signals: defined({ pubmed_types: fromPubmedIndex ? r.pubTypeList?.pubType : undefined }),
    open_access_url: pdf?.url,
    metrics: defined({ citations: r.citedByCount }),
    found_via: via,
  });
}

export async function searchEuropePmc(http: Http, query: string, o: ScholarlyOptions): Promise<SourceCandidate[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${qs({ query, format: "json", resultType: "core", pageSize: o.limit ?? 25, email: o.contactEmail })}`;
  const r = await getJson<{ resultList: { result: EPMCResult[] } }>(http, url);
  return r.resultList.result.flatMap((x) => fromEuropePmc(x, `europepmc:${query}`) ?? []);
}

// --- Semantic Scholar -----------------------------------------------------------------
type S2Paper = {
  paperId: string;
  title?: string | null;
  year?: number | null;
  venue?: string | null;
  authors?: { name: string }[];
  externalIds?: { DOI?: string; PubMed?: string; PubMedCentral?: string } | null;
  publicationTypes?: string[] | null;
  abstract?: string | null;
  openAccessPdf?: { url?: string | null } | null;
  citationCount?: number | null;
};

export const S2_FIELDS = "title,year,venue,authors,externalIds,publicationTypes,abstract,openAccessPdf,citationCount";

export function fromS2(p: S2Paper, via: string): SourceCandidate | undefined {
  const title = stripTags(p.title);
  if (!title) return undefined;
  const pmc = p.externalIds?.PubMedCentral;
  return defined({
    kind: "paper" as const,
    title,
    ids: defined({ s2: p.paperId, doi: normDoi(p.externalIds?.DOI), pmid: p.externalIds?.PubMed, pmcid: pmc ? `PMC${pmc.replace(/^PMC/, "")}` : undefined }),
    authors: (p.authors ?? []).map((a) => a.name),
    year: year(p.year),
    venue: p.venue || undefined,
    abstract: p.abstract ?? undefined,
    signals: defined({ s2_types: p.publicationTypes ?? undefined }),
    open_access_url: p.openAccessPdf?.url || undefined,
    metrics: defined({ citations: p.citationCount ?? undefined }),
    found_via: via,
  });
}

export async function searchSemanticScholar(http: Http, query: string, o: ScholarlyOptions): Promise<SourceCandidate[]> {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?${qs({ query, limit: o.limit ?? 25, fields: S2_FIELDS })}`;
  const r = await getJson<{ data?: S2Paper[] }>(http, url);
  return (r.data ?? []).flatMap((p) => fromS2(p, `semanticscholar:${query}`) ?? []);
}

// --- Crossref -------------------------------------------------------------------------
type CRItem = {
  DOI: string;
  title?: string[];
  author?: { given?: string; family?: string; name?: string }[];
  issued?: { "date-parts"?: (number | null)[][] };
  type?: string;
  "container-title"?: string[];
  abstract?: string;
  "is-referenced-by-count"?: number;
  URL?: string;
};

export function fromCrossref(i: CRItem, via: string): SourceCandidate | undefined {
  const title = stripTags(i.title?.[0]);
  if (!title) return undefined;
  const kind = i.type === "book" || i.type === "monograph" || i.type === "book-chapter" ? ("book" as const) : ("paper" as const);
  return defined({
    kind,
    title,
    ids: defined({ doi: normDoi(i.DOI) }),
    authors: (i.author ?? []).map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean),
    year: year(i.issued?.["date-parts"]?.[0]?.[0]),
    venue: i["container-title"]?.[0],
    abstract: stripTags(i.abstract?.replace(/<jats:title>[^<]*<\/jats:title>/g, "")),
    signals: defined({ crossref_type: i.type }),
    metrics: defined({ citations: i["is-referenced-by-count"] }),
    found_via: via,
  });
}

const CROSSREF_TYPES = ["journal-article", "book", "book-chapter", "monograph", "proceedings-article", "posted-content", "report"];

export async function searchCrossref(http: Http, query: string, o: ScholarlyOptions): Promise<SourceCandidate[]> {
  // Crossref also indexes figures, tables, and dataset components; keep scholarly works only.
  const filter = CROSSREF_TYPES.map((t) => `type:${t}`).join(",");
  const url = `https://api.crossref.org/works?${qs({ query, rows: o.limit ?? 25, mailto: o.contactEmail, filter, select: "DOI,title,author,issued,type,container-title,abstract,is-referenced-by-count,URL" })}`;
  const r = await getJson<{ message: { items: CRItem[] } }>(http, url);
  return r.message.items.flatMap((i) => fromCrossref(i, `crossref:${query}`) ?? []);
}

// --- Unpaywall ------------------------------------------------------------------------
export type OpenAccess = { is_oa: boolean; pdf_url?: string; landing_url?: string; license?: string; host_type?: string };

export async function unpaywall(http: Http, doi: string, o: ScholarlyOptions): Promise<OpenAccess> {
  const url = `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?${qs({ email: o.contactEmail })}`;
  type Loc = { url?: string; url_for_pdf?: string | null; license?: string | null; host_type?: string };
  const r = await getJson<{ is_oa: boolean; best_oa_location?: Loc | null; oa_locations?: Loc[] }>(http, url);
  const withPdf = [r.best_oa_location, ...(r.oa_locations ?? [])].find((l) => l?.url_for_pdf);
  const best = withPdf ?? r.best_oa_location ?? undefined;
  return defined({ is_oa: r.is_oa, pdf_url: withPdf?.url_for_pdf ?? undefined, landing_url: best?.url, license: best?.license ?? undefined, host_type: best?.host_type }) as OpenAccess;
}

export const SCHOLARLY = {
  openalex: searchOpenAlex,
  pubmed: searchPubmed,
  europepmc: searchEuropePmc,
  semanticscholar: searchSemanticScholar,
  crossref: searchCrossref,
} as const;
export type ScholarlyDb = keyof typeof SCHOLARLY;
