// M9 spike (design P27): can our own Meta app, in development mode, read a third-party
// Instagram Business/Creator account by username through Business Discovery?
//
//   npm run spike:instagram -- <username> [<username> ...]
//
// Reads META_ACCESS_TOKEN (+ optional META_APP_ID / META_APP_SECRET) from .env. If the
// token is short-lived and the app id/secret are set, it is exchanged for a 60-day token
// and written back to .env. Never prints tokens.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const GRAPH = "https://graph.facebook.com/v24.0";
const envPath = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);

const usernames = process.argv.slice(2);
if (usernames.length === 0) fail("usage: npm run spike:instagram -- <username> [...]");
let token = process.env.META_ACCESS_TOKEN || fail("META_ACCESS_TOKEN is empty in .env");

function fail(msg: string): never {
  console.error(`FAIL ${msg}`);
  process.exit(1);
}

async function graph(path: string, params: Record<string, string> = {}): Promise<any> {
  const url = new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries({ ...params, access_token: token })) url.searchParams.set(k, v);
  const res = await fetch(url);
  const body: any = await res.json();
  if (body.error) throw new Error(`${path}: ${body.error.message} (code ${body.error.code}${body.error.error_subcode ? `/${body.error.error_subcode}` : ""})`);
  return body;
}

function saveEnv(key: string, value: string) {
  const text = readFileSync(envPath, "utf8");
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, "m");
  writeFileSync(envPath, re.test(text) ? text.replace(re, line) : `${text.trimEnd()}\n${line}\n`, { mode: 0o600 });
}

// 1. Token: who, which permissions, when it expires.
const { META_APP_ID: appId, META_APP_SECRET: appSecret } = process.env;
if (appId && appSecret) {
  const dbg = await graph("debug_token", { input_token: token }).catch(() => null);
  const expires = dbg?.data?.expires_at as number | undefined;
  if (expires && expires * 1000 - Date.now() < 7 * 86400_000) {
    const ex = await graph("oauth/access_token", {
      grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: token,
    });
    token = ex.access_token;
    saveEnv("META_ACCESS_TOKEN", token);
    console.log(`ok   exchanged for a long-lived token (~${Math.round((ex.expires_in ?? 0) / 86400)} days), saved to .env`);
  }
}
const perms = (await graph("me/permissions")).data.filter((p: any) => p.status === "granted").map((p: any) => p.permission);
console.log(`ok   token granted: ${perms.join(", ")}`);
for (const need of ["instagram_basic", "pages_show_list", "pages_read_engagement"]) {
  if (!perms.includes(need)) console.log(`warn missing permission ${need}`);
}

// 2. Our own IG professional account id (via the linked Facebook Page).
let igId = process.env.IG_BUSINESS_ACCOUNT_ID;
if (!igId) {
  const pages = (await graph("me/accounts", { fields: "name,instagram_business_account" })).data as any[];
  const linked = pages.find((p) => p.instagram_business_account?.id);
  if (!linked) fail(`no Facebook Page with a linked Instagram professional account (pages seen: ${pages.map((p) => p.name).join(", ") || "none"})`);
  igId = linked.instagram_business_account.id as string;
  saveEnv("IG_BUSINESS_ACCOUNT_ID", igId);
  console.log(`ok   IG account ${igId} via Page "${linked.name}", saved to .env`);
}

// 3. Business Discovery on third-party accounts.
let passed = 0;
for (const u of usernames) {
  const fields = `business_discovery.username(${u}){username,name,biography,website,followers_count,media_count,media.limit(5){caption,media_type,like_count,comments_count,view_count,timestamp,permalink}}`;
  try {
    const bd = (await graph(igId, { fields })).business_discovery;
    const media = (bd.media?.data ?? []) as any[];
    const email = /[\w.+-]+@[\w-]+\.[\w.-]+/.exec(bd.biography ?? "")?.[0];
    console.log(`ok   @${bd.username}: ${bd.followers_count} followers, ${bd.media_count} posts, email in bio: ${email ? "yes" : "no"}`);
    for (const m of media) {
      console.log(`       ${m.timestamp?.slice(0, 10)} ${m.media_type} views=${m.view_count ?? "-"} likes=${m.like_count ?? "-"} caption=${JSON.stringify((m.caption ?? "").slice(0, 60))}`);
    }
    passed++;
  } catch (e) {
    console.log(`FAIL @${u}: ${(e as Error).message}`);
  }
}
console.log(passed === usernames.length ? `PASS ${passed}/${usernames.length}` : `RESULT ${passed}/${usernames.length}`);
process.exit(passed === usernames.length ? 0 : 1);
