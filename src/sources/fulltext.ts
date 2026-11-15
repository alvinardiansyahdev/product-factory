import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { redact, type Http } from "./http.ts";
import type { TextSegment } from "./model.ts";

const run = promisify(execFile);
const require = createRequire(import.meta.url);

// --- PDF ------------------------------------------------------------------------------
// pdftotext separates pages with a form feed, so each segment's locator is its page number.
export async function pdfToSegments(file: string): Promise<TextSegment[]> {
  const { stdout } = await run("pdftotext", ["-enc", "UTF-8", file, "-"], { maxBuffer: 256 * 1024 * 1024 });
  return stdout
    .split("\f")
    .map((t, i) => ({ locator: `p.${i + 1}`, text: t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() }))
    .filter((s) => s.text.length > 0);
}

export async function downloadPdfSegments(http: Http, url: string): Promise<TextSegment[]> {
  const r = await http.get(url, { accept: "application/pdf" });
  if (r.status !== 200) throw new Error(`HTTP ${r.status} downloading ${redact(url)}`);
  if (r.body.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error(`not a PDF (${r.contentType || "unknown type"}): ${redact(url)}`);
  const dir = mkdtempSync(join(tmpdir(), "pf-pdf-"));
  try {
    const file = join(dir, "doc.pdf");
    writeFileSync(file, r.body);
    return await pdfToSegments(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// --- PMC open-access full text (JATS XML from the Europe PMC REST API) ----------------
export function jatsToSegments(xml: string): TextSegment[] {
  // linkedom parses JATS as HTML well enough for <sec>, <title>, and <p>.
  const { parseHTML } = require("linkedom") as typeof import("linkedom");
  const { document } = parseHTML(`<html><body>${xml.replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, "")}</body></html>`);
  const clean = (t: string) => t.replace(/\s+/g, " ").trim();
  const out: TextSegment[] = [];
  let n = 0;
  for (const p of document.querySelectorAll("abstract p, body p, body list-item, back ack p")) {
    if (p.closest("table-wrap, fig") && p.tagName !== "P") continue;
    const text = clean(p.textContent ?? "");
    if (!text) continue;
    const sec = p.closest("sec")?.querySelector("title")?.textContent;
    const where = p.closest("abstract") ? "Abstract" : sec ? clean(sec).slice(0, 80) : "";
    n++;
    out.push({ locator: `¶${n}${where ? ` (§${where})` : ""}`, text });
  }
  return out;
}

export async function pmcSegments(http: Http, pmcid: string): Promise<TextSegment[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/${encodeURIComponent(pmcid)}/fullTextXML`;
  const r = await http.get(url, { accept: "application/xml" });
  if (r.status !== 200) throw new Error(`HTTP ${r.status} for ${pmcid} full text (not in the open-access subset?)`);
  return jatsToSegments(r.body.toString("utf8"));
}

// --- YouTube transcripts via yt-dlp ---------------------------------------------------
export type Transcript = {
  video_id: string;
  title: string;
  channel?: string;
  upload_year?: number;
  duration_s?: number;
  language: string;
  automatic: boolean;
  segments: TextSegment[];
};

const clock = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mmss = `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return h ? `${h}:${mmss}` : mmss;
};

const toSeconds = (t: string) => {
  const parts = t.split(":").map(Number);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
};

// YouTube's automatic captions repeat each line across rolling cues; keep each line once and
// group the text into windows so a quote can point to a timestamp.
export function parseVtt(vtt: string, windowS = 30): TextSegment[] {
  const out: TextSegment[] = [];
  let windowStart = -1;
  let buf: string[] = [];
  let last = "";
  const flush = () => {
    if (buf.length) out.push({ locator: clock(windowStart), text: buf.join(" ") });
    buf = [];
  };
  for (const block of vtt.replace(/\r/g, "").split(/\n\n+/)) {
    const lines = block.split("\n");
    const timing = lines.findIndex((l) => l.includes("-->"));
    if (timing < 0) continue;
    const start = toSeconds(lines[timing]!.split("-->")[0]!.trim().split(" ")[0]!);
    for (const raw of lines.slice(timing + 1)) {
      const line = raw.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&nbsp;/g, " ").trim();
      if (!line || line === last) continue;
      last = line;
      if (windowStart < 0 || start - windowStart >= windowS) {
        flush();
        windowStart = start;
      }
      buf.push(line);
    }
  }
  flush();
  return out;
}

function ytDlpArgs(): string[] {
  // `uv tool install "yt-dlp[default]" --with deno` puts deno beside yt-dlp, not on PATH.
  const deno = join(homedir(), ".local/share/uv/tools/yt-dlp/bin/deno");
  return existsSync(deno) ? ["--js-runtimes", `deno:${deno}`] : [];
}

export function youtubeId(input: string): string {
  const m = /(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/.exec(input);
  if (m) return m[1]!;
  if (/^[\w-]{11}$/.test(input)) return input;
  throw new Error(`not a YouTube video id or URL: ${input}`);
}

type VideoInfo = {
  title: string;
  channel?: string;
  upload_date?: string;
  duration?: number;
  subtitles?: Record<string, unknown>;
  automatic_captions?: Record<string, unknown>;
};

// One caption track per video: the uploader's English captions, else YouTube's automatic
// captions in the spoken language (en-orig), else automatic English. Asking for several tracks
// at once, or for "en" when it is a machine-translated variant, trips YouTube's 429 limit.
export function captionChoice(info: Pick<VideoInfo, "subtitles" | "automatic_captions">): { lang: string; automatic: boolean } | null {
  const manual = ["en", "en-US", "en-GB"].find((l) => info.subtitles?.[l]);
  if (manual) return { lang: manual, automatic: false };
  const auto = ["en-orig", "en"].find((l) => info.automatic_captions?.[l]);
  return auto ? { lang: auto, automatic: true } : null;
}

export async function fetchTranscript(videoIdOrUrl: string): Promise<Transcript> {
  const id = youtubeId(videoIdOrUrl);
  const dir = mkdtempSync(join(tmpdir(), "pf-ytdlp-"));
  const url = `https://www.youtube.com/watch?v=${id}`;
  const out = join(dir, "%(id)s.%(ext)s");
  try {
    await run("yt-dlp", [...ytDlpArgs(), "--skip-download", "--write-info-json", "--no-warnings", "-o", out, url], { timeout: 180_000, maxBuffer: 64 * 1024 * 1024 });
    const info = JSON.parse(readFileSync(join(dir, `${id}.info.json`), "utf8")) as VideoInfo;
    const choice = captionChoice(info);
    if (!choice) throw new Error(`video ${id} has no English captions`);
    const subs = choice.automatic ? "--write-auto-subs" : "--write-subs";
    await run("yt-dlp", [...ytDlpArgs(), "--skip-download", subs, "--sub-langs", choice.lang, "--sub-format", "vtt", "--sleep-subtitles", "5", "--no-warnings", "-o", out, url], {
      timeout: 180_000,
      maxBuffer: 64 * 1024 * 1024,
    });
    const pick = readdirSync(dir).find((f) => f === `${id}.${choice.lang}.vtt`);
    if (!pick) throw new Error(`video ${id}: yt-dlp wrote no ${choice.lang} captions`);
    return {
      video_id: id,
      title: info.title,
      ...(info.channel ? { channel: info.channel } : {}),
      ...(info.upload_date ? { upload_year: Number(info.upload_date.slice(0, 4)) } : {}),
      ...(info.duration ? { duration_s: info.duration } : {}),
      language: choice.lang,
      automatic: choice.automatic,
      segments: parseVtt(readFileSync(join(dir, pick), "utf8")),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
