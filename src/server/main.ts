// pf web server: npm run web [-- --port 4317]. Listens on 127.0.0.1 only.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { CODE_ROOT, loadRegistry, spawnDriver } from "../core/driver.ts";
import { createApp } from "./app.ts";
import type { Root } from "./views.ts";

const { values } = parseArgs({ options: { port: { type: "string" } } });
const port = Number(values.port ?? process.env.PF_PORT ?? 4317);
const workspace = resolve(process.env.PF_WORKSPACE ?? join(CODE_ROOT, "workspace"));
const dist = join(CODE_ROOT, "web", "dist");

const roots: Root[] = [
  { name: "main", dir: resolve(CODE_ROOT) },
  { name: "toy", dir: join(CODE_ROOT, "spikes", "toy") },
].map((r) => ({ ...r, registry: () => loadRegistry(r.dir) }));

const app = createApp({
  workspace,
  roots,
  drive: (runId) => spawnDriver(workspace, runId),
  allowedHosts: [`127.0.0.1:${port}`, `localhost:${port}`],
});

if (!existsSync(join(dist, "index.html"))) console.warn("web/dist is missing; run `npm run web:build` (npm run web does it for you)");
app.all("/api/*", (c) => c.json({ error: `no API route ${c.req.method} ${c.req.path}; restart the server if the web UI is newer than it` }, 404));
app.use("/*", serveStatic({ root: dist }));
app.get("*", serveStatic({ root: dist, path: "index.html" }));

serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, () => console.log(`pf web on http://127.0.0.1:${port}  (workspace ${workspace})`));
