import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import MarkdownIt from "markdown-it";

// Product export (owner U3): Markdown is the editable source, HTML + CSS sets the typography,
// and Chrome prints the PDF the buyer receives. Assets are written beside it as Markdown and,
// for spreadsheet templates, CSV.

export type RenderInput = {
  dir: string;
  title: string;
  promise: string;
  sections: { section_id: string; title: string; markdown: string }[];
  assets: { id: string; title: string; markdown: string; csv: string | null }[];
  references: { id: string; title: string; kind: string; tier: string; year: number | null; url: string | null }[];
  chrome?: string | undefined;
};

const CSS = `
@page { size: A4; margin: 22mm 20mm 24mm; }
:root { --ink: #16161a; --muted: #5b5c63; --rule: #dcdce2; --accent: #7c3aed; }
html { font-family: Georgia, "Times New Roman", serif; font-size: 11pt; line-height: 1.55; color: var(--ink); background: #fff; }
body { margin: 0; }
h1, h2, h3 { font-family: "Helvetica Neue", Arial, sans-serif; line-height: 1.2; }
h1 { font-size: 26pt; margin: 0 0 12pt; }
h2 { font-size: 16pt; margin: 0 0 10pt; color: var(--accent); }
h3 { font-size: 12pt; margin: 16pt 0 6pt; }
.cover { min-height: 230mm; display: flex; flex-direction: column; justify-content: center; }
.cover .promise { font-size: 13pt; color: var(--muted); max-width: 140mm; }
section.chapter, section.asset, section.refs { break-before: page; }
.cite { font-family: "Helvetica Neue", Arial, sans-serif; font-size: 8pt; color: var(--muted); }
table { border-collapse: collapse; width: 100%; font-size: 9.5pt; margin: 8pt 0; }
th, td { border: 1px solid var(--rule); padding: 4pt 6pt; text-align: left; vertical-align: top; }
blockquote { margin: 8pt 0; padding: 6pt 10pt; border-left: 3px solid var(--accent); background: #f6f4fb; }
ol.refs { font-size: 9pt; padding-left: 18pt; }
ol.refs li { margin-bottom: 4pt; }
`;

const md = new MarkdownIt({ html: false, linkify: true, typographer: true });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
// Source refs like [S012, S040] render small, as citations.
const cites = (html: string) => html.replace(/\[(S\d{3,}(?:, S\d{3,})*)\]/g, '<span class="cite">[$1]</span>');

export function productMarkdown(i: RenderInput): string {
  return [
    `# ${i.title}`,
    "",
    i.promise,
    "",
    ...i.sections.flatMap((s) => [`## ${s.title}`, "", s.markdown.replace(/^#{1,2} .*\n+/, ""), ""]),
    ...i.assets.flatMap((a) => [`## ${a.title}`, "", a.markdown, ""]),
    "## References",
    "",
    ...i.references.map((r) => `- [${r.id}] ${r.title}${r.year ? ` (${r.year})` : ""}. ${r.kind}, tier ${r.tier}.${r.url ? ` ${r.url}` : ""}`),
    "",
  ].join("\n");
}

export function productHtml(i: RenderInput): string {
  const body = [
    `<section class="cover"><h1>${esc(i.title)}</h1><p class="promise">${esc(i.promise)}</p></section>`,
    ...i.sections.map((s) => `<section class="chapter"><h2>${esc(s.title)}</h2>${cites(md.render(s.markdown.replace(/^#{1,2} .*\n+/, "")))}</section>`),
    ...i.assets.map((a) => `<section class="asset"><h2>${esc(a.title)}</h2>${md.render(a.markdown)}</section>`),
    `<section class="refs"><h2>References</h2><ol class="refs">${i.references
      .map((r) => `<li id="${r.id}"><b>${r.id}</b> ${esc(r.title)}${r.year ? ` (${r.year})` : ""}. ${esc(r.kind)}, tier ${r.tier}.${r.url ? ` <a href="${esc(r.url)}">${esc(r.url)}</a>` : ""}</li>`)
      .join("")}</ol></section>`,
  ].join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(i.title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}

export async function renderProduct(i: RenderInput): Promise<{ dir: string; markdown: string; html: string; pdf: string | null; asset_files: string[]; pdf_error?: string }> {
  mkdirSync(join(i.dir, "assets"), { recursive: true });
  const markdown = join(i.dir, "product.md");
  const html = join(i.dir, "product.html");
  writeFileSync(markdown, productMarkdown(i));
  writeFileSync(html, productHtml(i));
  const asset_files: string[] = [];
  for (const a of i.assets) {
    const f = join(i.dir, "assets", `${a.id}.md`);
    writeFileSync(f, `# ${a.title}\n\n${a.markdown}\n`);
    asset_files.push(f);
    if (a.csv) {
      const c = join(i.dir, "assets", `${a.id}.csv`);
      writeFileSync(c, a.csv.endsWith("\n") ? a.csv : `${a.csv}\n`);
      asset_files.push(c);
    }
  }
  const pdf = join(i.dir, "product.pdf");
  try {
    const { default: puppeteer } = await import("puppeteer-core");
    const browser = await puppeteer.launch({ executablePath: i.chrome ?? process.env.CHROME_PATH ?? "/usr/bin/google-chrome-stable", headless: true });
    try {
      const page = await browser.newPage();
      await page.setContent(productHtml(i), { waitUntil: "load" });
      await page.pdf({ path: pdf, format: "A4", printBackground: true, preferCSSPageSize: true });
    } finally {
      await browser.close();
    }
    return { dir: i.dir, markdown, html, pdf, asset_files };
  } catch (e) {
    return { dir: i.dir, markdown, html, pdf: null, asset_files, pdf_error: (e as Error).message.split("\n")[0]! };
  }
}
