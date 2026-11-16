import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captionChoice, pdfToSegments, parseVtt, youtubeId } from "./fulltext.ts";
import { addPdfUpload, addTranscript, addTrendsCsv, enrichPubmedTypes, gatherYoutube, searchScholarly } from "./gather.ts";
import { createHttp, redact, type Http } from "./http.ts";
import type { SourceCandidate } from "./model.ts";
import { fromCrossref, fromEuropePmc, fromOpenAlex, fromPubmed, fromS2, openAlexQuery, unpaywall } from "./scholarly.ts";
import { SourceRegistry } from "./store.ts";
import { classifyTier, tierFromPubmedTypes } from "./tiering.ts";
import { hnToPage, htmlToPage } from "./web.ts";
import { parseTrendsCsv, summarizeTimeline } from "./trends.ts";

const FIX = new URL("./fixtures/", import.meta.url).pathname;
const fixture = (name: string) => readFileSync(join(FIX, name), "utf8");
const json = (name: string) => JSON.parse(fixture(name));
const opts = { contactEmail: "owner@example.com" };

// Serves recorded responses by URL; anything unmatched is a 404 so tests notice.
function fakeHttp(routes: [RegExp, string | (() => { status: number; body: string })][]): Http & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async get(url) {
      calls.push(url);
      for (const [re, r] of routes)
        if (re.test(url)) {
          const res = typeof r === "string" ? { status: 200, body: fixture(r) } : r();
          return { status: res.status, contentType: "application/json", body: Buffer.from(res.body) };
        }
      return { status: 404, contentType: "text/plain", body: Buffer.from("no route") };
    },
  };
}

const SCHOLARLY_ROUTES: [RegExp, string][] = [
  [/api\.openalex\.org/, "openalex.json"],
  [/esearch\.fcgi/, "pubmed-esearch.json"],
  [/esummary\.fcgi/, "pubmed-esummary.json"],
  [/europepmc/, "europepmc.json"],
  [/api\.crossref\.org/, "crossref.json"],
];

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pf-sources-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("OpenAlex queries", () => {
  it("drops wildcards, which OpenAlex's stemmed search refuses", () => {
    expect(openAlexQuery('("niche demand" OR "e-book*") AND tailor*')).toBe('("niche demand" OR "e-book") AND tailor');
  });
});

describe("adapters parse the real responses", () => {
  it("OpenAlex", () => {
    const raw = json("openalex.json").results[0];
    const c = fromOpenAlex(raw, "openalex:q")!;
    expect(c.title).toBe(raw.title);
    expect(c.ids.openalex).toMatch(/^W\d+$/);
    if (raw.doi) expect(c.ids.doi).toBe(raw.doi.replace("https://doi.org/", "").toLowerCase());
    expect(c.signals.openalex_type).toBe(raw.type);
    if (raw.abstract_inverted_index) expect(c.abstract!.split(" ").length).toBeGreaterThan(20);
    expect(c.authors.length).toBe(raw.authorships.length);
  });

  it("PubMed summaries carry publication types and ids", () => {
    const r = json("pubmed-esummary.json").result;
    const c = fromPubmed(r[r.uids[0]], "pubmed:q")!;
    expect(c.ids.pmid).toBe(r.uids[0]);
    expect(c.signals.pubmed_types).toEqual(r[r.uids[0]].pubtype);
    expect(c.year).toBeGreaterThan(1990);
  });

  it("Europe PMC uses PubMed types only for PubMed-indexed records", () => {
    for (const raw of json("europepmc.json").resultList.result) {
      const c = fromEuropePmc(raw, "europepmc:q")!;
      expect(c.title.length).toBeGreaterThan(0);
      if (raw.source === "MED") expect(c.signals.pubmed_types).toEqual(raw.pubTypeList.pubType);
      else expect(c.signals.pubmed_types).toBeUndefined();
      expect(c.abstract ?? "").not.toMatch(/<[a-z]/);
    }
  });

  it("Crossref", () => {
    const raw = json("crossref.json").message.items[0];
    const c = fromCrossref(raw, "crossref:q")!;
    expect(c.ids.doi).toBe(raw.DOI.toLowerCase());
    expect(c.signals.crossref_type).toBe(raw.type);
  });

  it("Semantic Scholar (shape from the Graph API docs; the keyless pool refused live recording)", () => {
    const c = fromS2(
      { paperId: "abc", title: "A meta-analysis of X", year: 2021, externalIds: { DOI: "10.1/AB", PubMed: "123", PubMedCentral: "456" }, publicationTypes: ["Review", "MetaAnalysis"], authors: [{ name: "A B" }], openAccessPdf: { url: "https://x/y.pdf" }, citationCount: 4 },
      "s2:q",
    )!;
    expect(c.ids).toEqual({ s2: "abc", doi: "10.1/ab", pmid: "123", pmcid: "PMC456" });
    expect(c.signals.s2_types).toEqual(["Review", "MetaAnalysis"]);
    expect(c.open_access_url).toBe("https://x/y.pdf");
  });

  it("Unpaywall prefers a location with a PDF", async () => {
    const http = fakeHttp([[/unpaywall/, "unpaywall.json"]]);
    const oa = await unpaywall(http, "10.1371/journal.pone.0213946", opts);
    expect(oa.is_oa).toBe(true);
    expect(oa.pdf_url).toMatch(/^https?:\/\//);
  });

  it("YouTube search becomes video Sources with statistics, comments become one T5 Source", async () => {
    const http = fakeHttp([
      [/\/search\?/, "youtube-search.json"],
      [/\/videos\?/, "youtube-videos.json"],
      [/commentThreads/, "youtube-comments.json"],
    ]);
    const reg = new SourceRegistry(dir);
    const r = await gatherYoutube(http, reg, "freelance scope creep", { key: "SECRET", comments: 3 });
    const videos = reg.list().filter((s) => s.kind === "video");
    const threads = reg.list().filter((s) => s.kind === "community_post");
    expect(videos.length).toBe(json("youtube-videos.json").items.length);
    expect(videos[0]!.metrics?.views).toBeGreaterThan(0);
    expect(threads.length).toBe(videos.length);
    expect(threads[0]!.tier.tier).toBe("T5");
    const text = reg.text(threads[0]!.id)!;
    expect(text.segments.length).toBe(3);
    expect(text.segments[0]!.locator).toMatch(/^comment \S+ \(\d+ likes\)/);
    expect(r.errors).toEqual([]);
  });

  it("comments turned off is not an error", async () => {
    const http = fakeHttp([
      [/\/search\?/, "youtube-search.json"],
      [/\/videos\?/, "youtube-videos.json"],
      [/commentThreads/, () => ({ status: 403, body: '{"error":{"errors":[{"reason":"commentsDisabled"}]}}' })],
    ]);
    const r = await gatherYoutube(http, new SourceRegistry(dir), "q", { key: "K", comments: 5 });
    expect(r.errors).toEqual([]);
  });
});

describe("http client", () => {
  it("redacts keys and emails", () => {
    expect(redact("https://x/y?key=ABC&q=1&email=a@b.c&mailto=z")).toBe("https://x/y?key=***&q=1&email=***&mailto=***");
  });

  it("retries 429 with Retry-After, caches 200s, and sends host-only headers to that host", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    let n = 0;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, headers: init.headers as Record<string, string> });
      n++;
      if (n === 1) return new Response("slow down", { status: 429, headers: { "retry-after": "2" } });
      return new Response('{"ok":true}', { status: 200 });
    }) as unknown as typeof fetch;
    const sleeps: number[] = [];
    const http = createHttp({ userAgent: "t", fetchImpl, sleep: async (ms) => void sleeps.push(ms), cacheDir: join(dir, "cache"), hostHeaders: { "api.semanticscholar.org": { "x-api-key": "S2KEY" } } });
    const a = await http.get("https://api.semanticscholar.org/x?key=SECRET");
    expect(a.status).toBe(200);
    expect(sleeps).toContain(2000);
    expect(seen[0]!.headers["x-api-key"]).toBe("S2KEY");
    await http.get("https://api.semanticscholar.org/x?key=SECRET");
    expect(n).toBe(2);
    await http.get("https://api.openalex.org/works");
    expect(seen.at(-1)!.headers["x-api-key"]).toBeUndefined();
    const cached = readFileSync(join(dir, "cache", (await import("node:fs")).readdirSync(join(dir, "cache"))[0]!), "utf8");
    expect(cached).not.toContain("SECRET");
  });

  it("adds host-only query parameters at send time and keeps them out of the cache", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string) => (seen.push(url), new Response('{"ok":true}', { status: 200 }))) as unknown as typeof fetch;
    const http = createHttp({ userAgent: "t", fetchImpl, sleep: async () => {}, cacheDir: join(dir, "cache-p"), hostParams: { "api.openalex.org": { api_key: "OAKEY" } } });
    await http.get("https://api.openalex.org/works?search=x");
    await http.get("https://example.org/page");
    expect(seen).toEqual(["https://api.openalex.org/works?search=x&api_key=OAKEY", "https://example.org/page"]);
    const fs = await import("node:fs");
    for (const f of fs.readdirSync(join(dir, "cache-p"))) expect(readFileSync(join(dir, "cache-p", f), "utf8")).not.toContain("OAKEY");
  });

  it("does not wait out a Retry-After longer than two minutes", async () => {
    let n = 0;
    const fetchImpl = (async () => (n++, new Response("later", { status: 429, headers: { "retry-after": "3600" } }))) as unknown as typeof fetch;
    const sleeps: number[] = [];
    const http = createHttp({ userAgent: "t", fetchImpl, sleep: async (ms) => void sleeps.push(ms) });
    expect((await http.get("https://example.org/x")).status).toBe(429);
    expect(n).toBe(1);
    expect(sleeps).toEqual([]);
  });

  it("gives up on a hung server after the timeout instead of waiting forever", async () => {
    let calls = 0;
    const fetchImpl = ((_url: string, init: RequestInit) => {
      calls++;
      return new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));
    }) as unknown as typeof fetch;
    const http = createHttp({ userAgent: "t", fetchImpl, timeoutMs: 50, sleep: async () => {} });
    await expect(http.get("https://slow.example/page")).rejects.toThrow(/timed out after 0.05s/);
    expect(calls).toBe(1);
  });
});

describe("evidence tiers", () => {
  const paper = (title: string, signals: SourceCandidate["signals"] = {}) => classifyTier({ kind: "paper", title, signals });

  it("PubMed types: strongest design wins; Journal Article decides only alone", () => {
    expect(tierFromPubmedTypes(["Journal Article", "Review"])?.tier).toBe("T4");
    expect(tierFromPubmedTypes(["Journal Article", "Systematic Review", "Review"])?.tier).toBe("T1");
    expect(tierFromPubmedTypes(["Journal Article", "Meta-Analysis"])?.tier).toBe("T1");
    expect(tierFromPubmedTypes(["Journal Article", "Randomized Controlled Trial"])?.tier).toBe("T2");
    expect(tierFromPubmedTypes(["Journal Article", "Observational Study"])?.tier).toBe("T3");
    expect(tierFromPubmedTypes(["Journal Article"])?.tier).toBe("T3");
    expect(tierFromPubmedTypes(["Case Reports", "Journal Article"])?.tier).toBe("T4");
    expect(tierFromPubmedTypes(["Practice Guideline"])?.tier).toBe("T1");
    expect(tierFromPubmedTypes(["Journal Article", "Retracted Publication"])?.exclude).toMatch(/Retracted/);
  });

  it("without PubMed types, falls back to other databases and the title", () => {
    expect(paper("Effects of X: a systematic review and meta-analysis").tier).toBe("T1");
    expect(paper("Protocol for a systematic review of X").tier).toBe("T4");
    expect(paper("A randomised controlled trial of X in Y").tier).toBe("T2");
    expect(paper("X in Y", { openalex_type: "review" }).tier).toBe("T4");
    expect(paper("X in Y", { openalex_type: "article" }).tier).toBe("T3");
    expect(paper("X in Y", { s2_types: ["MetaAnalysis"] }).tier).toBe("T1");
    expect(paper("X in Y", { s2_types: ["CaseReport"] }).tier).toBe("T4");
    expect(paper("X in Y", { openalex_type: "editorial" }).tier).toBe("T4");
    expect(paper("Adherence to guideline recommendations among GPs", { openalex_type: "article" }).tier).toBe("T3");
    expect(paper("Clinical practice guideline for the management of insomnia").tier).toBe("T1");
    expect(paper("Barriers to implementing clinical practice guidelines in primary care", { openalex_type: "article" }).tier).toBe("T3");
    expect(paper("X", { retracted: true }).exclude).toBe("retracted");
  });

  it("PubMed types override other signals", () => {
    expect(paper("A narrative overview", { pubmed_types: ["Randomized Controlled Trial"], openalex_type: "review" }).tier).toBe("T2");
  });

  it("non-papers", () => {
    expect(classifyTier({ kind: "community_post", title: "r/freelance thread", signals: {} }).tier).toBe("T5");
    expect(classifyTier({ kind: "video", title: "How I price", signals: {} }).tier).toBe("T5");
    expect(classifyTier({ kind: "guideline", title: "WHO guideline", signals: {} }).tier).toBe("T1");
  });
});

describe("source registry", () => {
  const c = (over: Partial<SourceCandidate>): SourceCandidate => ({ kind: "paper", title: "Burnout among the self-employed: a cohort study", ids: {}, authors: [], signals: {}, found_via: "test", ...over });

  it("merges the same work found by different databases, keeping one S### id", () => {
    const reg = new SourceRegistry(dir);
    expect(reg.add(c({ ids: { doi: "10.1/x", openalex: "W1" }, signals: { openalex_type: "article" }, found_via: "openalex:q" }))).toEqual({ id: "S001", created: true });
    expect(reg.add(c({ ids: { doi: "10.1/X", pmid: "9" }, signals: { pubmed_types: ["Journal Article", "Meta-Analysis"] }, found_via: "pubmed:q" }))).toEqual({ id: "S001", created: false });
    expect(reg.add(c({ ids: { pmid: "9" }, authors: ["A", "B"], found_via: "europepmc:q" }))).toEqual({ id: "S001", created: false });
    expect(reg.add(c({ title: "Something else entirely about deposits", ids: { doi: "10.1/y" } })).id).toBe("S002");
    const s = reg.get("S001")!;
    expect(s.ids).toEqual({ doi: "10.1/x", openalex: "W1", pmid: "9" });
    expect(s.found_via).toEqual(["openalex:q", "pubmed:q", "europepmc:q"]);
    expect(s.tier).toMatchObject({ tier: "T1", by: "pubmed" });
    expect(s.authors).toEqual(["A", "B"]);
  });

  it("matches on a long identical title when no identifier is shared", () => {
    const reg = new SourceRegistry(dir);
    reg.add(c({ ids: { doi: "10.1/x" }, year: 2020 }));
    expect(reg.add(c({ ids: { s2: "zz" }, year: 2021 })).created).toBe(false);
    expect(reg.add(c({ ids: { s2: "yy" }, year: 2015 })).created).toBe(true);
  });

  it("keeps a vetter's tier through later merges and survives a reload", () => {
    const reg = new SourceRegistry(dir);
    reg.add(c({ ids: { doi: "10.1/x" } }));
    reg.setTier("S001", { tier: "T4", reason: "industry-funded survey", by: "vetter" });
    reg.add(c({ ids: { doi: "10.1/x" }, signals: { pubmed_types: ["Meta-Analysis"] } }));
    reg.save();
    const again = new SourceRegistry(dir);
    expect(again.get("S001")!.tier).toEqual({ tier: "T4", reason: "industry-funded survey", by: "vetter" });
    expect(again.get("S001")!.signals.pubmed_types).toEqual(["Meta-Analysis"]);
  });

  it("marks retracted work excluded", () => {
    const reg = new SourceRegistry(dir);
    reg.add(c({ ids: { doi: "10.1/r" }, signals: { retracted: true } }));
    expect(reg.get("S001")!.excluded_reason).toBe("retracted");
  });

  it("YouTube URL forms collapse to one video", () => {
    const reg = new SourceRegistry(dir);
    reg.add({ kind: "video", title: "v", ids: { youtube: "arj7oStGLkU", url: "https://www.youtube.com/watch?v=arj7oStGLkU&utm_source=x" }, authors: [], signals: {}, found_via: "a" });
    expect(reg.add({ kind: "video", title: "v", ids: { url: "https://m.youtube.com/watch?v=arj7oStGLkU" }, authors: [], signals: {}, found_via: "b" }).created).toBe(false);
  });
});

describe("gathering", () => {
  it("asks every database, merges duplicates, reports a failing one, and looks up PubMed types", async () => {
    const http = fakeHttp([...SCHOLARLY_ROUTES, [/semanticscholar/, () => ({ status: 429, body: "Too Many Requests" })]]);
    const reg = new SourceRegistry(dir);
    const r = await searchScholarly(http, reg, "self-employed burnout", { ...opts, limit: 3 });
    expect(r.errors.map((e) => e.db)).toEqual(["semanticscholar"]);
    expect(r.created + r.merged).toBeGreaterThanOrEqual(12);
    expect(reg.list().length).toBe(r.created);
    expect(new Set(reg.list().map((s) => s.id)).size).toBe(reg.list().length);
    for (const s of reg.list().filter((s) => s.ids.pmid && json("pubmed-esummary.json").result.uids.includes(s.ids.pmid)))
      expect(s.signals.pubmed_types?.length).toBeGreaterThan(0);
    expect(new SourceRegistry(dir).list().length).toBe(reg.list().length);
    expect(http.calls.some((u) => u.includes("owner%40example.com") || u.includes("owner@example.com"))).toBe(true);
  });

  it("enrichment is a no-op once every PMID has types", async () => {
    const http = fakeHttp(SCHOLARLY_ROUTES);
    const reg = new SourceRegistry(dir);
    await searchScholarly(http, reg, "q", { ...opts, dbs: ["pubmed"], limit: 3 });
    const before = http.calls.length;
    expect(await enrichPubmedTypes(http, reg, opts)).toBe(0);
    expect(http.calls.length).toBe(before);
  });
});

describe("full text", () => {
  it("PDF pages become p.N segments", async () => {
    const segs = await pdfToSegments(join(FIX, "two-pages.pdf"));
    expect(segs.map((s) => s.locator)).toEqual(["p.1", "p.2"]);
    expect(segs[1]!.text).toContain("30 percent up front");
  });

  it("an uploaded PDF becomes a T4 Source with its text", async () => {
    const reg = new SourceRegistry(dir);
    const r = await addPdfUpload(reg, join(FIX, "two-pages.pdf"), { title: "Freelance handbook" });
    expect(r).toEqual({ id: "S001", pages: 2 });
    expect(reg.get("S001")!.tier.tier).toBe("T4");
    expect(reg.text("S001")!.segments[0]!.text).toContain("written scope");
    expect((await addPdfUpload(reg, join(FIX, "two-pages.pdf"), {})).id).toBe("S001");
  });

  it("an uploaded research paper keeps its kind and DOI", async () => {
    const reg = new SourceRegistry(dir);
    await addPdfUpload(reg, join(FIX, "two-pages.pdf"), { kind: "paper", title: "Long tail", doi: "10.1287/mnsc.1110.1371", year: 2011, authors: ["Brynjolfsson"] });
    expect(reg.get("S001")).toMatchObject({ kind: "paper", year: 2011, authors: ["Brynjolfsson"], ids: { doi: "10.1287/mnsc.1110.1371" } });
  });

  it("asks for one caption track: the uploader's English, else the spoken-language automatic track", () => {
    expect(captionChoice({ subtitles: { "en-GB": [] }, automatic_captions: { "en-orig": [], en: [] } })).toEqual({ lang: "en-GB", automatic: false });
    expect(captionChoice({ automatic_captions: { "en-orig": [], en: [], de: [] } })).toEqual({ lang: "en-orig", automatic: true });
    expect(captionChoice({ automatic_captions: { en: [] } })).toEqual({ lang: "en", automatic: true });
    expect(captionChoice({ automatic_captions: { de: [] } })).toBeNull();
  });

  it("automatic captions: rolling repeats removed, timestamps kept", () => {
    const segs = parseVtt(fixture("auto-captions.vtt"));
    expect(segs[0]!.locator).toBe("00:12");
    const words = segs.flatMap((s) => s.text.split(" "));
    expect(segs.map((s) => s.text).join(" ")).toContain("college I was a government major");
    let repeats = 0;
    const lines = segs.flatMap((s) => s.text.split(/(?<=[a-z]) (?=[A-Z])/));
    for (let i = 1; i < lines.length; i++) if (lines[i] === lines[i - 1]) repeats++;
    expect(repeats).toBe(0);
    expect(words.length).toBeGreaterThan(50);
    expect(segs.every((s) => /^\d{2}:\d{2}$/.test(s.locator))).toBe(true);
  });

  it("a transcript registers as a video with segments", async () => {
    const reg = new SourceRegistry(dir);
    const r = await addTranscript(reg, "https://youtu.be/arj7oStGLkU", async (id) => ({ video_id: youtubeId(id), title: "Inside the mind", channel: "TED", upload_year: 2016, language: "en-orig", automatic: true, segments: parseVtt(fixture("auto-captions.vtt")) }));
    expect(r.id).toBe("S001");
    expect(reg.get("S001")!.ids.youtube).toBe("arj7oStGLkU");
    expect(reg.text("S001")!.origin).toMatch(/automatic captions/);
  });

  it("youtubeId accepts the usual URL forms", () => {
    for (const u of ["https://www.youtube.com/watch?v=arj7oStGLkU&t=3", "https://youtu.be/arj7oStGLkU", "https://www.youtube.com/shorts/arj7oStGLkU", "arj7oStGLkU"]) expect(youtubeId(u)).toBe("arj7oStGLkU");
    expect(() => youtubeId("nope")).toThrow();
  });
});

describe("Google Trends CSV", () => {
  const timeline = 'Category: All categories\n\nWeek,freelance: (Worldwide),upwork: (Worldwide)\n2021-11-07,50,<1\n2021-11-14,60,10\n2021-11-21,70,20\n2021-11-28,80,30\n2021-12-05,100,40\n';
  const related = 'Category: All categories\n\nTOP\nfreelance jobs,100\nfreelance work,45\n\nRISING\nfreelance ai,Breakout\nfiverr freelance,+250%\n';

  it("timeline", () => {
    const t = parseTrendsCsv(timeline);
    if (t.type !== "timeline") throw new Error("expected timeline");
    expect(t.terms).toEqual([
      { term: "freelance", geo: "Worldwide" },
      { term: "upwork", geo: "Worldwide" },
    ]);
    expect(t.points[0]!.values).toEqual([50, 0.5]);
    expect(summarizeTimeline(t)[0]).toMatchObject({ term: "freelance", average: 72, peak_date: "2021-12-05", change_pct: 100 });
  });

  it("quoted header variant", () => {
    const t = parseTrendsCsv('"Time","freelance"\n"2024-01-01","12"\n');
    expect(t).toMatchObject({ type: "timeline", terms: [{ term: "freelance" }], points: [{ date: "2024-01-01", values: [12] }] });
  });

  it("related queries", () => {
    expect(parseTrendsCsv(related)).toEqual({
      type: "related_queries",
      top: [
        { query: "freelance jobs", value: 100 },
        { query: "freelance work", value: 45 },
      ],
      rising: [
        { query: "freelance ai", growth: "Breakout" },
        { query: "fiverr freelance", growth: "+250%" },
      ],
    });
  });

  it("imports as a dataset Source with citable segments, and rejects other CSVs", () => {
    const reg = new SourceRegistry(dir);
    const r = addTrendsCsv(reg, "multiTimeline.csv", timeline);
    expect(reg.get(r.id)!.kind).toBe("dataset");
    expect(reg.text(r.id)!.segments.find((s) => s.locator === "2021-12-05")!.text).toBe("freelance=100, upwork=40");
    expect(() => parseTrendsCsv("a,b\n1,2\n")).toThrow(/not a Google Trends export/);
  });
});

describe("web pages", () => {
  it("reads every comment of a Hacker News thread, one segment per paragraph", () => {
    const page = hnToPage({ id: 1, author: "op", title: "Ask HN: Late invoices?", text: null, created_at: "2026-01-01T00:00:00Z", children: [
      { id: 2, author: "a", title: null, text: "Switched to 50% upfront.<p>Lost a couple of prospects &amp; it&#x27;s fine.", created_at: "", children: [{ id: 3, author: "b", title: null, text: "Same here.", created_at: "", children: [] }] },
    ] });
    expect(page.segments).toEqual([
      { locator: "story 1 title", text: "Ask HN: Late invoices?" },
      { locator: "comment 2 by a ¶1", text: "Switched to 50% upfront." },
      { locator: "comment 2 by a ¶2", text: "Lost a couple of prospects & it's fine." },
      { locator: "comment 3 by b ¶1", text: "Same here." },
    ]);
  });

  it("reads an article that a script-rendered page keeps only inside <noscript>", () => {
    const para = "Discover recommends your products to prospective customers beyond your existing audience. ".repeat(4);
    const html = `<html><head><title>Help</title></head><body><noscript><article><h1>Discover</h1><h3>Eligibility</h3><p>${para}</p><p>${para}</p></article></noscript><div id="app"></div></body></html>`;
    const page = htmlToPage(html, "https://example.com/help");
    expect(page.segments.length).toBeGreaterThanOrEqual(2);
    expect(page.segments[0]?.text).toContain("prospective customers");
  });
});
