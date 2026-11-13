import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { downloadPdfSegments } from "./fulltext.ts";
import { redact, type Http } from "./http.ts";
import type { SourceCandidate, TextSegment } from "./model.ts";

export type WebPage = { url: string; title: string; byline?: string; site?: string; published?: string; segments: TextSegment[] };

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

// Main article text, one segment per paragraph or list item. The locator names the paragraph
// number and the nearest heading, so a reader can find a quote on the live page.
export function htmlToPage(html: string, url: string): Omit<WebPage, "url"> {
  const { document } = parseHTML(html);
  const meta = (sel: string) => document.querySelector(sel)?.getAttribute("content") ?? undefined;
  const readable = (doc: unknown) => new Readability(doc as Document, { charThreshold: 200 }).parse();
  // Script-rendered pages (e.g. Gumroad's help centre) keep the article only inside <noscript>,
  // which the parser reads as raw text. Retry with that wrapper removed.
  const article = readable(document) ?? readable(parseHTML(html.replace(/<\/?noscript[^>]*>/gi, "")).document);
  if (!article?.content) throw new Error(`no readable article text at ${redact(url)}`);
  const { document: body } = parseHTML(`<html><body>${article.content}</body></html>`);
  const segments: TextSegment[] = [];
  let heading = "";
  let n = 0;
  for (const el of body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,td,dd,figcaption")) {
    const text = clean(el.textContent ?? "");
    if (!text) continue;
    if (/^H[1-6]$/.test(el.tagName)) {
      heading = text;
      continue;
    }
    // A list item or cell containing a nested paragraph is counted once, at the paragraph.
    if (el.querySelector("p,li")) continue;
    n++;
    segments.push({ locator: `¶${n}${heading ? ` (§${heading.slice(0, 80)})` : ""}`, text });
  }
  const published = meta('meta[property="article:published_time"]') ?? meta('meta[name="citation_publication_date"]') ?? meta('meta[name="dc.date"]') ?? article.publishedTime ?? undefined;
  return {
    title: clean(article.title || document.title || url),
    ...(article.byline ? { byline: clean(article.byline) } : {}),
    ...(article.siteName ? { site: clean(article.siteName) } : {}),
    ...(published ? { published } : {}),
    segments,
  };
}

export async function fetchWebPage(http: Http, url: string): Promise<WebPage> {
  if (/\.pdf($|\?)/i.test(url)) return { url, title: url.split("/").pop()!, segments: await downloadPdfSegments(http, url) };
  const r = await http.get(url, { accept: "text/html,application/xhtml+xml,application/pdf" });
  if (r.status !== 200) throw new Error(`HTTP ${r.status} fetching ${redact(url)}`);
  if (r.body.subarray(0, 5).toString("latin1") === "%PDF-") return { url, title: url.split("/").pop()!, segments: await downloadPdfSegments(http, url) };
  return { url, ...htmlToPage(r.body.toString("utf8"), url) };
}

export function webCandidate(p: WebPage, via: string, kind: SourceCandidate["kind"] = "web_page"): SourceCandidate {
  const year = p.published ? Number(p.published.slice(0, 4)) : undefined;
  return {
    kind,
    title: p.title,
    ids: { url: p.url },
    authors: p.byline ? [p.byline] : [],
    ...(year && year > 1900 ? { year } : {}),
    venue: p.site ?? new URL(p.url).host.replace(/^www\./, ""),
    signals: {},
    found_via: via,
  };
}
