import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadSourceKeys, sourceHttp } from "./config.ts";
import { addPdfUpload, addSavedHtml, PDF_KINDS, type PdfKind, addTranscript, addTrendsCsv, addWebPage, fetchFullText, gatherYoutube, searchScholarly, WEB_KINDS, type WebKind } from "./gather.ts";
import { SCHOLARLY, type ScholarlyDb } from "./scholarly.ts";
import { skillRegistry } from "../forge/skillpack.ts";
import { SourceRegistry } from "./store.ts";

export const SOURCES_USAGE = `pf sources <command> [--into <dir> | --skill <skill>]   (default dir: workspace/sources)
  search <query> [--db openalex,pubmed,europepmc,semanticscholar,crossref] [--limit N]
  youtube <query> [--limit N] [--comments N]
  transcript <youtube url or id>
  fulltext <S###>
  pdf <file.pdf> [--title <text>] [--kind pdf_upload|paper|book|guideline] [--doi <doi>] [--year N] [--authors "A, B"]
  web <url> [--kind web_page|guideline|paper|book]
  html <saved-page.html> --url <original url> [--kind ...]   (for sites that block scripts)
  trends <multiTimeline.csv | relatedQueries.csv>
  list`;

export async function sourcesCli(argv: string[], workspace: string, root: string): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { skill: { type: "string" }, url: { type: "string" }, kind: { type: "string" }, into: { type: "string" }, db: { type: "string" }, limit: { type: "string" }, comments: { type: "string" }, title: { type: "string" }, doi: { type: "string" }, year: { type: "string" }, authors: { type: "string" } },
  });
  const [command, ...rest] = positionals;
  const arg = rest.join(" ");
  const reg = values.skill ? skillRegistry(root, workspace, values.skill) : new SourceRegistry(resolve(values.into ?? join(workspace, "sources")));
  const limit = values.limit ? Number(values.limit) : undefined;
  const need = (what: string) => {
    if (!arg) throw new Error(`usage:\n${SOURCES_USAGE}\nmissing ${what}`);
    return arg;
  };
  const keys = () => loadSourceKeys();
  const http = () => sourceHttp(keys(), join(workspace, "cache", "http"));
  const opts = () => {
    const k = keys();
    return { contactEmail: k.contactEmail, ...(k.ncbiKey ? { ncbiKey: k.ncbiKey } : {}), ...(limit ? { limit } : {}) };
  };

  switch (command) {
    case "search": {
      const dbs = values.db?.split(",").map((d) => d.trim()) as ScholarlyDb[] | undefined;
      for (const d of dbs ?? []) if (!(d in SCHOLARLY)) throw new Error(`unknown database ${d}; use ${Object.keys(SCHOLARLY).join(", ")}`);
      const r = await searchScholarly(http(), reg, need("query"), { ...opts(), ...(dbs ? { dbs } : {}) });
      printSources(reg, r.ids);
      console.log(`\n${r.created} new, ${r.merged} merged into existing; registry ${reg.dir} has ${reg.list().length}`);
      for (const e of r.errors) console.log(`  ${e.db} failed: ${e.error.slice(0, 160)}`);
      return;
    }
    case "youtube": {
      const k = keys();
      if (!k.youtubeKey) throw new Error("YOUTUBE_API_KEY is empty in .env");
      const r = await gatherYoutube(http(), reg, need("query"), { key: k.youtubeKey, ...(limit ? { limit } : {}), ...(values.comments ? { comments: Number(values.comments) } : {}) });
      printSources(reg, r.ids);
      for (const e of r.errors) console.log(`  ${e.db} failed: ${e.error.slice(0, 160)}`);
      return;
    }
    case "transcript": {
      const r = await addTranscript(reg, need("YouTube URL or id"));
      console.log(`${r.id}: ${r.segments} segments from ${r.automatic ? "automatic" : "uploaded"} captions`);
      return;
    }
    case "fulltext": {
      const r = await fetchFullText(http(), reg, need("source id"), opts());
      console.log(`${arg}: ${r.pages} pages from ${r.origin}`);
      return;
    }
    case "pdf": {
      const kind = (values.kind ?? "pdf_upload") as PdfKind;
      if (!PDF_KINDS.includes(kind)) throw new Error(`--kind is one of ${PDF_KINDS.join(", ")}`);
      const r = await addPdfUpload(reg, resolve(need("file")), {
        kind,
        ...(values.title ? { title: values.title } : {}),
        ...(values.doi ? { doi: values.doi } : {}),
        ...(values.year ? { year: Number(values.year) } : {}),
        ...(values.authors ? { authors: values.authors.split(",").map((a) => a.trim()).filter(Boolean) } : {}),
      });
      console.log(`${r.id}: ${r.pages} pages`);
      return;
    }
    case "web":
    case "html": {
      const kind = (values.kind ?? "web_page") as WebKind;
      if (!WEB_KINDS.includes(kind)) throw new Error(`--kind is one of ${WEB_KINDS.join(", ")}`);
      if (command === "html" && !values.url) throw new Error("html needs --url <original page url>");
      const r = command === "web" ? await addWebPage(http(), reg, need("url"), kind) : addSavedHtml(reg, resolve(need("file")), values.url!, kind);
      console.log(`${r.id}: ${r.segments} paragraphs, "${r.title}"`);
      return;
    }
    case "trends": {
      const r = addTrendsCsv(reg, resolve(need("CSV file")));
      console.log(`${r.id} (${r.type})\n${JSON.stringify(r.summary, null, 2)}`);
      return;
    }
    case "list":
      printSources(reg, reg.list().map((s) => s.id));
      return;
    default:
      throw new Error(`usage:\n${SOURCES_USAGE}`);
  }
}

function printSources(reg: SourceRegistry, ids: readonly string[]) {
  for (const id of ids) {
    const s = reg.get(id)!;
    const where = s.ids.doi ? `doi:${s.ids.doi}` : s.ids.pmid ? `pmid:${s.ids.pmid}` : (s.ids.url ?? s.ids.file ?? "");
    console.log(`${s.id} ${s.tier.tier}${s.excluded_reason ? " EXCLUDED" : ""} ${s.kind.padEnd(14)} ${s.year ?? "    "} ${s.title.slice(0, 90)}${reg.text(id) ? " [text]" : ""}\n      ${where}  (${s.tier.reason}; via ${s.found_via.length})`);
  }
}
