import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { CODE_ROOT } from "../core/driver.ts";
import { createHttp, type Http } from "./http.ts";

export type SourceKeys = { youtubeKey?: string; contactEmail: string; ncbiKey?: string; s2Key?: string; openalexKey?: string };

// Keys are read into this object only, never into process.env, so agent and tool
// subprocesses (which inherit process.env) cannot see them.
export function loadSourceKeys(envFile = join(CODE_ROOT, ".env")): SourceKeys {
  const env = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
  const contactEmail = env.CONTACT_EMAIL?.trim();
  if (!contactEmail) throw new Error(`CONTACT_EMAIL is empty in ${envFile}; OpenAlex, NCBI, Crossref, and Unpaywall need it`);
  return {
    contactEmail,
    ...(env.YOUTUBE_API_KEY?.trim() ? { youtubeKey: env.YOUTUBE_API_KEY.trim() } : {}),
    ...(env.NCBI_API_KEY?.trim() ? { ncbiKey: env.NCBI_API_KEY.trim() } : {}),
    ...(env.SEMANTIC_SCHOLAR_API_KEY?.trim() ? { s2Key: env.SEMANTIC_SCHOLAR_API_KEY.trim() } : {}),
    ...(env.OPENALEX_API_KEY?.trim() ? { openalexKey: env.OPENALEX_API_KEY.trim() } : {}),
  };
}

export function sourceHttp(keys: SourceKeys, cacheDir?: string): Http {
  return createHttp({
    userAgent: `product-factory/0.1 (mailto:${keys.contactEmail})`,
    ...(cacheDir ? { cacheDir, cacheTtlMs: 7 * 24 * 3600 * 1000 } : {}),
    ...(keys.ncbiKey ? { minIntervalMs: { "eutils.ncbi.nlm.nih.gov": 110 } } : {}),
    ...(keys.s2Key ? { hostHeaders: { "api.semanticscholar.org": { "x-api-key": keys.s2Key } } } : {}),
    // Without a key OpenAlex shares one small daily budget per IP and answers 429.
    ...(keys.openalexKey ? { hostParams: { "api.openalex.org": { api_key: keys.openalexKey } } } : {}),
  });
}
