// M3 acceptance: the toy flow is started, watched, and approved from a real browser.
// Real pipeline: web server -> detached `pf resume` driver -> real `claude -p` agent call.
//   npm run spike:web [-- --show]   (--show opens a visible Chrome window)
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import puppeteer, { type Page } from "puppeteer-core";
import { CODE_ROOT } from "../src/core/driver.ts";

const { values } = parseArgs({ options: { show: { type: "boolean" }, port: { type: "string" } } });
const PORT = Number(values.port ?? 4391);
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome-stable";
const workspace = process.env.PF_WORKSPACE ?? join(CODE_ROOT, "workspace");
const EDITED_TITLE = "Edited in the browser";

const checks: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

async function clickButton(page: Page, scope: string, text: string): Promise<void> {
  const buttons = await page.$$(`${scope} button`);
  for (const b of buttons) if ((await b.evaluate((el) => el.textContent?.trim())) === text) return b.click();
  throw new Error(`no button "${text}" in ${scope}`);
}

async function waitFor<T>(what: string, fn: () => Promise<T | undefined>, timeoutMs: number): Promise<T> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timed out waiting for ${what}`);
}

const runState = (page: Page) => page.$eval(".run-head .badge", (el) => el.getAttribute("data-state") ?? "").catch(() => "");
const stepStates = (page: Page) =>
  page.$$eval(".canvas .node", (els) => els.map((el) => `${el.getAttribute("data-path")}=${/\bs-([a-z_]+)/.exec(el.className)?.[1]}`));

execFileSync("npm", ["run", "web:build"], { cwd: CODE_ROOT, stdio: "ignore" });
const server = spawn(process.execPath, ["--import", "tsx", join(CODE_ROOT, "src/server/main.ts"), "--port", String(PORT)], {
  cwd: CODE_ROOT,
  env: { ...process.env, PF_WORKSPACE: workspace },
  stdio: ["ignore", "pipe", "inherit"],
});
const browser = await puppeteer.launch({ executablePath: CHROME, headless: !values.show, defaultViewport: { width: 1280, height: 900 } });
let runId = "";
try {
  await waitFor("server", () => fetch(`${BASE}/api/flows`).then((r) => (r.ok ? true : undefined), () => undefined), 20_000);
  const page = await browser.newPage();
  const consoleErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));

  // Start
  await page.goto(BASE);
  await page.click(".side-nav a[href='#/new']");
  await page.waitForSelector(".flow-pick[data-flow='toy/toy']");
  await page.click(".flow-pick[data-flow='toy/toy']");
  const prefilled = await page.$eval("textarea[name=input]", (el) => (el as HTMLTextAreaElement).value);
  check("start form prefilled with the flow's example input", prefilled.includes("Freelancers lose money"));
  await page.click("button.start-button");
  runId = await waitFor("run page", async () => /#\/runs\/([^/]+)/.exec(page.url())?.[1], 10_000);
  console.log(`run ${runId}`);

  // Watch: record every step state the page shows until the gate opens.
  const seen = new Set<string>();
  let sawActivity = false;
  await waitFor(
    "gate",
    async () => {
      for (const s of await stepStates(page)) seen.add(s);
      sawActivity ||= (await page.$$(".ev-tool")).length > 0;
      return (await runState(page)) === "waiting_for_gate" ? true : undefined;
    },
    240_000,
  );
  check("page showed the agent step running live", seen.has("summarize=running"), [...seen].join(" "));
  check("page showed the agent's tool calls while it worked", sawActivity);
  await page.waitForSelector(".gate .gate-doc .doc-heading");
  const shownTitle = await page.$eval(".gate .doc-heading", (el) => el.textContent ?? "");
  const shownPoints = await page.$$eval(".gate .doc-list li", (els) => els.length);
  check("gate shows the content as a document, not JSON", shownTitle.length > 0 && shownPoints > 0, `title "${shownTitle}", ${shownPoints} points`);
  await page.screenshot({ path: join(workspace, "runs", runId, "web-gate.png"), fullPage: true });

  // Approve with an edit made in the form
  const shown = { points: Array.from({ length: shownPoints }) };
  await clickButton(page, ".gate", "Edit");
  const title = await page.waitForSelector(".gate .field input");
  await title!.evaluate((el) => (el as HTMLInputElement).select());
  await page.keyboard.press("Backspace");
  await page.type(".gate .field input", EDITED_TITLE);
  await clickButton(page, ".gate", "Preview");
  const previewTitle = await page.$eval(".gate .doc-heading", (el) => el.textContent);
  check("preview shows the edited title", previewTitle === EDITED_TITLE, previewTitle ?? "");
  const label = await page.$eval(".gate button.accent", (el) => el.textContent);
  check("editing switches the button to 'Approve with my edits'", label === "Approve with my edits", label ?? "");
  await page.click(".gate button.accent");
  await waitFor("done", async () => ((await runState(page)) === "done" ? true : undefined), 60_000);
  for (const s of await stepStates(page)) seen.add(s);
  await page.screenshot({ path: join(workspace, "runs", runId, "web-done.png"), fullPage: true });

  // Verify on disk, independent of the page
  const stepFile = (p: string) => JSON.parse(readFileSync(join(workspace, "runs", runId, "steps", p, "output.json"), "utf8")) as Record<string, unknown>;
  const run = JSON.parse(readFileSync(join(workspace, "runs", runId, "run.json"), "utf8")) as { state: string };
  const gate = stepFile("approve") as { edited: boolean; approved: { title: string } };
  const assembled = stepFile("assemble") as { title: string; points: unknown[] };
  check("run finished on disk", run.state === "done", run.state);
  check("gate output records the browser edit", gate.edited && gate.approved.title === EDITED_TITLE);
  check("later steps used the edited content", assembled.title === EDITED_TITLE && assembled.points.length === shown.points.length, JSON.stringify(assembled));
  check("every step done in the page", (await stepStates(page)).every((s) => s.endsWith("=done")), (await stepStates(page)).join(" "));
  check("no browser console errors", consoleErrors.length === 0, consoleErrors.join(" | "));
} catch (e) {
  check("acceptance flow completed", false, (e as Error).message);
} finally {
  await browser.close();
  server.kill();
}
const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed${runId ? `; run ${runId}, screenshots in workspace/runs/${runId}/web-*.png` : ""}`);
process.exit(failed === 0 ? 0 : 1);
