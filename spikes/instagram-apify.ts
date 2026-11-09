// M9 spike (design P30): read Instagram creator data through Apify instead of Meta's API.
//
//   npm run spike:instagram-apify -- <username> [<username> ...] [--download]
//
// Uses apify/instagram-profile-scraper (with the "about" add-on for country) and
// apify/instagram-reel-scraper (10 latest reels, no paid transcript/video add-ons).
// --download fetches one reel video from its CDN URL ourselves, to prove we can
// transcribe locally instead of paying for Apify's transcript add-on.
// Raw results go to workspace/spikes/instagram-apify/ (gitignored). Never prints the token.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const repo = fileURLToPath(new URL("..", import.meta.url));
const envPath = join(repo, ".env");
if (existsSync(envPath)) process.loadEnvFile(envPath);

const args = process.argv.slice(2);
const download = args.includes("--download");
const usernames = args.filter((a) => !a.startsWith("--")).map((u) => u.replace(/^@/, ""));
const token = process.env.APIFY_TOKEN;
if (!token) fail("APIFY_TOKEN is empty in .env");
if (usernames.length === 0) fail("usage: npm run spike:instagram-apify -- <username> [...] [--download]");

const outDir = join(repo, "workspace", "spikes", "instagram-apify");
mkdirSync(outDir, { recursive: true });

function fail(msg: string): never {
  console.error(`FAIL ${msg}`);
  process.exit(1);
}

async function runActor(actor: string, input: unknown): Promise<any[]> {
  const url = `https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?timeout=280`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(300_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${actor}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text) as any[];
}

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const pick = (o: any, ...keys: string[]) => keys.map((k) => o?.[k]).find((v) => v !== undefined && v !== null);

const t0 = Date.now();
const profiles = await runActor("apify~instagram-profile-scraper", { usernames, includeAboutSection: true });
const reels = await runActor("apify~instagram-reel-scraper", {
  username: usernames, resultsLimit: 10, skipPinnedPosts: true,
  includeTranscript: false, includeDownloadedVideo: false, includeSharesCount: false,
});
writeFileSync(join(outDir, "profiles.json"), JSON.stringify(profiles, null, 2));
writeFileSync(join(outDir, "reels.json"), JSON.stringify(reels, null, 2));
console.log(`ok   Apify runs finished in ${Math.round((Date.now() - t0) / 1000)}s; raw JSON in ${outDir}`);
if (profiles[0]) console.log(`     profile fields: ${Object.keys(profiles[0]).join(", ")}`);
if (reels[0]) console.log(`     reel fields: ${Object.keys(reels[0]).join(", ")}`);

let passed = 0;
for (const u of usernames) {
  const p = profiles.find((x) => (x.username ?? "").toLowerCase() === u.toLowerCase());
  if (!p || p.error) {
    console.log(`FAIL @${u}: ${p?.error ?? p?.errorDescription ?? "no profile returned"}`);
    continue;
  }
  const bio: string = p.biography ?? "";
  const email = pick(p, "businessEmail", "publicEmail") ?? EMAIL.exec(bio)?.[0];
  const country = pick(p.about ?? {}, "country") ?? pick(p, "country");
  const mine = reels.filter((r) => (pick(r, "ownerUsername") ?? "").toLowerCase() === u.toLowerCase());
  const views = mine.map((r) => Number(pick(r, "videoPlayCount", "videoViewCount") ?? NaN)).filter(Number.isFinite);
  const median = views.length ? [...views].sort((a, b) => a - b)[Math.floor(views.length / 2)] : undefined;
  console.log(`ok   @${p.username}: ${p.followersCount} followers, ${p.postsCount ?? "?"} posts, country=${country ?? "?"}, email=${email ? "yes" : "no"}, external=${p.externalUrl ?? "-"}`);
  console.log(`     ${mine.length} reels, median views=${median ?? "?"}, captions=${mine.filter((r) => r.caption).length}, video URLs=${mine.filter((r) => r.videoUrl).length}`);
  for (const r of mine.slice(0, 3)) {
    console.log(`       ${String(r.timestamp ?? "").slice(0, 10)} views=${pick(r, "videoPlayCount", "videoViewCount") ?? "-"} likes=${r.likesCount ?? "-"} ${JSON.stringify(String(r.caption ?? "").slice(0, 60))}`);
  }
  if (download && mine[0]?.videoUrl) {
    const res = await fetch(mine[0].videoUrl);
    const buf = Buffer.from(await res.arrayBuffer());
    const file = join(outDir, `${p.username}-${mine[0].shortCode ?? "reel"}.mp4`);
    writeFileSync(file, buf);
    console.log(`     ${res.ok ? "ok" : "FAIL"} downloaded one reel ourselves: ${(buf.length / 1e6).toFixed(1)} MB -> ${file}`);
  }
  passed++;
}
console.log(passed === usernames.length ? `PASS ${passed}/${usernames.length}` : `RESULT ${passed}/${usernames.length}`);
process.exit(passed === usernames.length ? 0 : 1);
