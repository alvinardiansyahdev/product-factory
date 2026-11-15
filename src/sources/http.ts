import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type HttpResponse = { status: number; contentType: string; body: Buffer };
export type Http = { get(url: string, headers?: Record<string, string>): Promise<HttpResponse> };

const SECRET_PARAMS = /([?&](?:key|api_key|apikey|email|mailto)=)[^&]*/gi;

// URLs carry the YouTube key and the contact email; anything logged or cached uses this form.
export function redact(url: string): string {
  return url.replace(SECRET_PARAMS, "$1***");
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    url: string,
    readonly body: string,
  ) {
    super(`HTTP ${status} from ${redact(url)}: ${body.slice(0, 200)}`);
  }
}

export type HttpOptions = {
  userAgent: string;
  minIntervalMs?: Record<string, number>;
  retries?: number;
  cacheDir?: string;
  cacheTtlMs?: number;
  // Headers sent only to one host, e.g. an API key that must not reach other services.
  hostHeaders?: Record<string, Record<string, string>>;
  // Query parameters added only for one host (OpenAlex takes its key as `api_key`). Added at
  // send time, so cache keys, logs and errors never hold them.
  hostParams?: Record<string, Record<string, string>>;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  // Covers the whole request including the body. A timed-out request is not retried.
  timeoutMs?: number;
};

// Per-host spacing keeps us inside each service's published rate limit.
const DEFAULT_INTERVALS: Record<string, number> = {
  "eutils.ncbi.nlm.nih.gov": 350,
  "api.semanticscholar.org": 1100,
  "api.openalex.org": 120,
  "api.crossref.org": 120,
  "api.unpaywall.org": 120,
  "www.ebi.ac.uk": 120,
};

export const MAX_RETRY_AFTER_S = 120;

function withParams(url: string, params: Record<string, string>): string {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

export function createHttp(opts: HttpOptions): Http {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const intervals = { ...DEFAULT_INTERVALS, ...opts.minIntervalMs };
  const nextSlot = new Map<string, number>();
  const retries = opts.retries ?? 4;
  const timeoutMs = opts.timeoutMs ?? 30_000;

  async function wait(host: string) {
    const gap = intervals[host] ?? 0;
    const now = Date.now();
    const at = Math.max(now, nextSlot.get(host) ?? 0);
    nextSlot.set(host, at + gap);
    if (at > now) await sleep(at - now);
  }

  const cachePath = (url: string) => opts.cacheDir && join(opts.cacheDir, `${createHash("sha256").update(redact(url)).digest("hex").slice(0, 32)}.json`);

  function readCache(url: string): HttpResponse | undefined {
    const p = cachePath(url);
    if (!p) return undefined;
    try {
      if (opts.cacheTtlMs !== undefined && Date.now() - statSync(p).mtimeMs > opts.cacheTtlMs) return undefined;
      const c = JSON.parse(readFileSync(p, "utf8")) as { status: number; contentType: string; body: string };
      return { status: c.status, contentType: c.contentType, body: Buffer.from(c.body, "base64") };
    } catch {
      return undefined;
    }
  }

  function writeCache(url: string, r: HttpResponse) {
    const p = cachePath(url);
    if (!p || r.status !== 200) return;
    mkdirSync(opts.cacheDir!, { recursive: true });
    writeFileSync(p, JSON.stringify({ url: redact(url), status: r.status, contentType: r.contentType, body: r.body.toString("base64") }));
  }

  return {
    async get(url, headers = {}) {
      const cached = readCache(url);
      if (cached) return cached;
      const host = new URL(url).host;
      for (let attempt = 0; ; attempt++) {
        await wait(host);
        let r: HttpResponse;
        let retryAfter: string | null = null;
        try {
          const params = opts.hostParams?.[host];
          const target = params ? withParams(url, params) : url;
          const res = await fetchImpl(target, {
            headers: { "user-agent": opts.userAgent, ...opts.hostHeaders?.[host], ...headers },
            redirect: "follow",
            signal: AbortSignal.timeout(timeoutMs),
          });
          retryAfter = res.headers.get("retry-after");
          r = { status: res.status, contentType: res.headers.get("content-type") ?? "", body: Buffer.from(await res.arrayBuffer()) };
        } catch (e) {
          const err = e as Error;
          if (err.name === "TimeoutError") throw new Error(`timed out after ${timeoutMs / 1000}s fetching ${redact(url)}`);
          if (attempt >= retries) throw new Error(`network error for ${redact(url)}: ${err.message}`);
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        const after = Number(retryAfter);
        // A server asking for a long pause (some send hours) would stall a whole flow step:
        // hand the 429 back so the caller records the failure and moves on.
        const tooLong = Number.isFinite(after) && after > MAX_RETRY_AFTER_S;
        if ((r.status === 429 || r.status >= 500) && attempt < retries && !tooLong) {
          await sleep(Number.isFinite(after) && after > 0 ? after * 1000 : 1500 * 2 ** attempt);
          continue;
        }
        writeCache(url, r);
        return r;
      }
    },
  };
}

export async function getJson<T>(http: Http, url: string): Promise<T> {
  const r = await http.get(url, { accept: "application/json" });
  const text = r.body.toString("utf8");
  if (r.status !== 200) throw new HttpError(r.status, url, text);
  return JSON.parse(text) as T;
}

export function qs(params: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") p.set(k, String(v));
  return p.toString();
}
