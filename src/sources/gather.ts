import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { downloadPdfSegments, fetchTranscript, pdfToSegments, pmcSegments, type Transcript } from "./fulltext.ts";
import type { Http } from "./http.ts";
import type { SourceCandidate, TextSegment } from "./model.ts";
import { pubmedSummaries, SCHOLARLY, unpaywall, type ScholarlyDb, type ScholarlyOptions } from "./scholarly.ts";
import type { SourceRegistry } from "./store.ts";
import { parseTrendsCsv, summarizeTimeline } from "./trends.ts";
import { fetchWebPage, htmlToPage, webCandidate } from "./web.ts";
import { commentsSource, searchYoutube, youtubeComments } from "./youtube.ts";

export type GatherReport = { ids: string[]; created: number; merged: number; errors: { db: string; error: string }[] };

function addAll(reg: SourceRegistry, cs: readonly SourceCandidate[], report: GatherReport) {
  for (const c of cs) {
    const r = reg.add(c);
    if (!report.ids.includes(r.id)) report.ids.push(r.id);
    if (r.created) report.created++;
    else report.merged++;
  }
}

// Asks every scholarly database the same query. One database failing (rate limit, outage)
// is reported, not fatal.
export async function searchScholarly(
  http: Http,
  reg: SourceRegistry,
  query: string,
  o: ScholarlyOptions & { dbs?: readonly ScholarlyDb[] },
): Promise<GatherReport> {
  const dbs = o.dbs ?? (Object.keys(SCHOLARLY) as ScholarlyDb[]);
  const report: GatherReport = { ids: [], created: 0, merged: 0, errors: [] };
  const results = await Promise.allSettled(dbs.map((db) => SCHOLARLY[db](http, query, o)));
  results.forEach((r, i) => {
    if (r.status === "fulfilled") addAll(reg, r.value, report);
    else report.errors.push({ db: dbs[i]!, error: (r.reason as Error).message });
  });
  try {
    await enrichPubmedTypes(http, reg, o);
  } catch (e) {
    report.errors.push({ db: "pubmed-types", error: (e as Error).message });
  }
  reg.save();
  return report;
}

// PubMed's curated publication types are the strongest tier evidence; fetch them for every
// Source that has a PMID but was found elsewhere.
export async function enrichPubmedTypes(http: Http, reg: SourceRegistry, o: ScholarlyOptions): Promise<number> {
  const need = reg.list().filter((s) => s.kind === "paper" && s.ids.pmid && !s.signals.pubmed_types?.length);
  if (!need.length) return 0;
  const byPmid = new Map(need.map((s) => [s.ids.pmid!, s.id]));
  const summaries = await pubmedSummaries(http, [...byPmid.keys()], o);
  for (const sum of summaries) {
    const id = byPmid.get(sum.uid);
    if (id && sum.pubtype?.length) reg.addSignals(id, { pubmed_types: sum.pubtype });
  }
  return summaries.length;
}

// Open-access full text: the adapter's own PDF link first, then Unpaywall by DOI.
export async function fetchFullText(http: Http, reg: SourceRegistry, id: string, o: ScholarlyOptions): Promise<{ origin: string; pages: number }> {
  const s = reg.get(id);
  if (!s) throw new Error(`no source ${id}`);
  const tried: string[] = [];
  if (s.ids.pmcid) {
    try {
      const segments = await pmcSegments(http, s.ids.pmcid);
      if (segments.length > 3) {
        reg.saveText({ source_id: id, origin: `Europe PMC full text ${s.ids.pmcid}`, segments });
        return { origin: `Europe PMC ${s.ids.pmcid}`, pages: segments.length };
      }
    } catch (e) {
      tried.push((e as Error).message);
    }
  }
  const candidates: string[] = [];
  if (s.open_access_url) candidates.push(s.open_access_url);
  if (s.ids.doi) {
    const oa = await unpaywall(http, s.ids.doi, o);
    if (oa.pdf_url) candidates.push(oa.pdf_url);
  }
  for (const url of [...new Set(candidates)]) {
    try {
      const segments = await downloadPdfSegments(http, url);
      if (segments.length) {
        reg.saveText({ source_id: id, origin: url, segments });
        return { origin: url, pages: segments.length };
      }
      tried.push(`${url}: no text`);
    } catch (e) {
      tried.push((e as Error).message);
    }
  }
  throw new Error(`no open-access PDF for ${id}${tried.length ? `; tried:\n  ${tried.join("\n  ")}` : " (no OA link, PMCID, or DOI)"}`);
}

export async function gatherYoutube(
  http: Http,
  reg: SourceRegistry,
  query: string,
  o: { key: string; limit?: number; comments?: number },
): Promise<GatherReport> {
  const report: GatherReport = { ids: [], created: 0, merged: 0, errors: [] };
  const videos = await searchYoutube(http, query, o);
  addAll(reg, videos, report);
  if (o.comments) {
    for (const v of videos) {
      try {
        const comments = await youtubeComments(http, v.ids.youtube!, { key: o.key, limit: o.comments });
        if (!comments.length) continue;
        const { candidate, segments } = commentsSource(v, comments);
        const r = reg.add(candidate);
        reg.saveText({ source_id: r.id, origin: candidate.ids.url!, segments });
        if (!report.ids.includes(r.id)) report.ids.push(r.id);
        if (r.created) report.created++;
      } catch (e) {
        report.errors.push({ db: `youtube-comments:${v.ids.youtube}`, error: (e as Error).message });
      }
    }
  }
  reg.save();
  return report;
}

export function transcriptCandidate(t: Transcript): SourceCandidate {
  return {
    kind: "video",
    title: t.title,
    ids: { youtube: t.video_id, url: `https://www.youtube.com/watch?v=${t.video_id}` },
    authors: t.channel ? [t.channel] : [],
    ...(t.upload_year ? { year: t.upload_year } : {}),
    venue: "YouTube",
    signals: {},
    found_via: `yt-dlp:${t.video_id}`,
  };
}

export async function addTranscript(reg: SourceRegistry, videoIdOrUrl: string, fetch = fetchTranscript): Promise<{ id: string; segments: number; automatic: boolean }> {
  const t = await fetch(videoIdOrUrl);
  const { id } = reg.add(transcriptCandidate(t));
  reg.saveText({ source_id: id, origin: `yt-dlp ${t.automatic ? "automatic" : "uploaded"} captions (${t.language})`, segments: t.segments });
  reg.save();
  return { id, segments: t.segments.length, automatic: t.automatic };
}

// An uploaded PDF is practitioner writing unless the owner says it is a paper, book or guideline.
export const PDF_KINDS = ["pdf_upload", "paper", "book", "guideline"] as const;
export type PdfKind = (typeof PDF_KINDS)[number];

export async function addPdfUpload(reg: SourceRegistry, file: string, meta: { kind?: PdfKind; title?: string; authors?: string[]; year?: number; doi?: string }): Promise<{ id: string; pages: number }> {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
  const segments: TextSegment[] = await pdfToSegments(file);
  if (!segments.length) throw new Error(`${file} has no extractable text (scanned images need OCR first)`);
  const { id } = reg.add({
    kind: meta.kind ?? "pdf_upload",
    title: meta.title ?? basename(file).replace(/\.pdf$/i, ""),
    ids: { file: `sha256:${hash}`, ...(meta.doi ? { doi: meta.doi } : {}) },
    authors: meta.authors ?? [],
    ...(meta.year ? { year: meta.year } : {}),
    signals: {},
    found_via: `upload:${basename(file)}`,
  });
  reg.saveText({ source_id: id, origin: `uploaded file ${basename(file)}`, segments });
  reg.save();
  return { id, pages: segments.length };
}

export function addTrendsCsv(reg: SourceRegistry, file: string, csv = readFileSync(file, "utf8")) {
  const t = parseTrendsCsv(csv);
  const hash = createHash("sha256").update(csv).digest("hex").slice(0, 16);
  if (t.type === "timeline") {
    const summary = summarizeTimeline(t);
    const label = t.terms.map((x) => `${x.term}${x.geo ? ` (${x.geo})` : ""}`).join(", ");
    const { id } = reg.add({
      kind: "dataset",
      title: `Google Trends interest over time: ${label}, ${t.points[0]?.date} to ${t.points.at(-1)?.date}`,
      ids: { file: `sha256:${hash}` },
      authors: ["Google Trends"],
      ...(t.points.at(-1) ? { year: Number(t.points.at(-1)!.date.slice(0, 4)) } : {}),
      venue: "Google Trends",
      signals: {},
      found_via: `trends-csv:${basename(file)}`,
    });
    reg.saveText({
      source_id: id,
      origin: `Google Trends export ${basename(file)}`,
      segments: [
        ...summary.map((s) => ({ locator: `summary:${s.term}`, text: `${s.term}: average ${s.average} of 100, peak ${s.peak_date}, change first to last fifth ${s.change_pct ?? "n/a"}%` })),
        ...t.points.map((p) => ({ locator: p.date, text: t.terms.map((x, i) => `${x.term}=${p.values[i]}`).join(", ") })),
      ],
    });
    reg.save();
    return { id, type: t.type, summary };
  }
  const { id } = reg.add({
    kind: "dataset",
    title: `Google Trends related queries (${t.top.length} top, ${t.rising.length} rising)`,
    ids: { file: `sha256:${hash}` },
    authors: ["Google Trends"],
    venue: "Google Trends",
    signals: {},
    found_via: `trends-csv:${basename(file)}`,
  });
  reg.saveText({
    source_id: id,
    origin: `Google Trends export ${basename(file)}`,
    segments: [...t.top.map((q) => ({ locator: `top:${q.query}`, text: `${q.query}: ${q.value}` })), ...t.rising.map((q) => ({ locator: `rising:${q.query}`, text: `${q.query}: ${q.growth}` }))],
  });
  reg.save();
  return { id, type: t.type, summary: { top: t.top.slice(0, 10), rising: t.rising.slice(0, 10) } };
}

export const WEB_KINDS = ["web_page", "guideline", "paper", "book"] as const;
export type WebKind = (typeof WEB_KINDS)[number];

export async function addWebPage(http: Http, reg: SourceRegistry, url: string, kind: WebKind = "web_page", via = `web:${url}`): Promise<{ id: string; segments: number; title: string }> {
  const page = await fetchWebPage(http, url);
  if (!page.segments.length) throw new Error(`no text found at ${url}`);
  const { id } = reg.add(webCandidate(page, via, kind));
  reg.saveText({ source_id: id, origin: url, segments: page.segments });
  reg.save();
  return { id, segments: page.segments.length, title: page.title };
}

// For sites that refuse scripted clients: the owner saves the page from a browser and imports it.
export function addSavedHtml(reg: SourceRegistry, file: string, url: string, kind: WebKind = "web_page"): { id: string; segments: number; title: string } {
  const page = { url, ...htmlToPage(readFileSync(file, "utf8"), url) };
  const { id } = reg.add(webCandidate(page, `saved-html:${basename(file)}`, kind));
  reg.saveText({ source_id: id, origin: `saved copy of ${url}`, segments: page.segments });
  reg.save();
  return { id, segments: page.segments.length, title: page.title };
}
