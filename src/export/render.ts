import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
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

// Fonts ship with the build (OFL-1.1, @fontsource) so every machine prints the same PDF.
const require = createRequire(import.meta.url);
const font = (pkg: string, file: string) => readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`)).toString("base64");
const FACES: [string, string, string, number, string][] = [
  ["Serif", "source-serif-4", "source-serif-4-latin-400-normal.woff2", 400, "normal"],
  ["Serif", "source-serif-4", "source-serif-4-latin-400-italic.woff2", 400, "italic"],
  ["Serif", "source-serif-4", "source-serif-4-latin-600-normal.woff2", 600, "normal"],
  ["Sans", "inter", "inter-latin-400-normal.woff2", 400, "normal"],
  ["Sans", "inter", "inter-latin-600-normal.woff2", 600, "normal"],
  ["Sans", "inter", "inter-latin-700-normal.woff2", 700, "normal"],
];
let fontCss: string | null = null;
const fonts = () =>
  (fontCss ??= FACES.map(([family, pkg, file, weight, style]) => `@font-face { font-family: "PF ${family}"; src: url(data:font/woff2;base64,${font(pkg, file)}) format("woff2"); font-weight: ${weight}; font-style: ${style}; }`).join("\n"));

// Print design: a calm ledger. Ink and paper for reading, one green accent for what the buyer
// does (step labels, checkboxes, script cards), amber only for the tier badges.
const CSS = `
@page { size: A4; margin: 20mm 20mm 22mm;
  @bottom-left { content: __TITLE__; font-family: "PF Sans", Arial, sans-serif; font-size: 7pt; color: #8a929c; }
  @bottom-right { content: counter(page); font-family: "PF Sans", Arial, sans-serif; font-size: 7pt; color: #8a929c; } }
@page :first { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
:root { --ink: #1c2633; --muted: #5d6673; --rule: #d9dde3; --paper: #f7f5f0; --accent: #1f6b52; --accent-soft: #e6f0eb; --amber: #9a6412; }
html { font-family: "PF Serif", Georgia, serif; font-size: 10.5pt; line-height: 1.6; color: var(--ink); background: #fff; }
body { margin: 0; }
h1, h2, h3, h4, .label, table, .cite, .meta, ol.toc, ol.refs { font-family: "PF Sans", Arial, sans-serif; }
h2 { font-size: 21pt; line-height: 1.2; font-weight: 700; margin: 4pt 0 14pt; letter-spacing: -0.01em; }
h3 { font-size: 12pt; font-weight: 600; margin: 18pt 0 6pt; break-after: avoid; }
h4 { font-size: 10.5pt; font-weight: 600; margin: 12pt 0 4pt; break-after: avoid; }
p { margin: 0 0 8pt; orphans: 3; widows: 3; }
strong { font-weight: 600; }
a { color: var(--accent); text-decoration: none; word-break: break-all; }
.label { font-size: 8pt; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: var(--accent); }

.cover { height: 297mm; box-sizing: border-box; padding: 38mm 24mm 26mm; background: var(--ink); color: #fff; display: flex; flex-direction: column; break-after: page; }
.cover .label { color: #9fd3bd; }
.cover h1 { font-size: 34pt; line-height: 1.1; font-weight: 700; margin: 10pt 0 18pt; max-width: 150mm; letter-spacing: -0.015em; }
.cover .promise { font-size: 12.5pt; line-height: 1.55; color: #d5dae1; max-width: 145mm; margin: 0; }
.cover .ledger { margin-top: auto; height: 34mm; background: repeating-linear-gradient(to bottom, transparent 0 7.5mm, rgba(255,255,255,0.18) 7.5mm 7.8mm); border-left: 1.5pt solid #9fd3bd; }
.cover .meta { margin-top: 10pt; font-size: 9pt; color: #aab3bf; }

section.toc { break-after: page; }
ol.toc { list-style: none; padding: 0; margin: 14pt 0 0; }
ol.toc li { display: flex; gap: 10pt; align-items: baseline; padding: 7pt 0; border-bottom: 0.75pt solid var(--rule); font-size: 10.5pt; }
ol.toc .n { flex: 0 0 52pt; font-size: 8pt; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--accent); }
ol.toc .group { margin-top: 14pt; border-bottom: none; font-size: 8pt; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }

section.chapter, section.asset, section.refs { break-before: page; }
.opener { border-top: 3pt solid var(--accent); padding-top: 10pt; margin-bottom: 6pt; }
section.asset .opener { border-top: 1.5pt dashed var(--accent); }
.note { font-family: "PF Sans", Arial, sans-serif; font-size: 8.5pt; color: var(--muted); margin: -6pt 0 12pt; }

.cite { font-size: 7pt; color: var(--muted); white-space: nowrap; }
ul, ol { padding-left: 16pt; margin: 0 0 8pt; }
li { margin-bottom: 3pt; }
li.task { list-style: none; margin-left: -16pt; padding-left: 18pt; text-indent: -18pt; }
.box { display: inline-block; width: 9pt; height: 9pt; border: 1pt solid var(--accent); border-radius: 1.5pt; margin-right: 8pt; vertical-align: -1pt; text-indent: 0; }

table { border-collapse: collapse; width: 100%; font-size: 8.8pt; line-height: 1.4; margin: 8pt 0 12pt; break-inside: auto; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { text-align: left; font-weight: 600; border-bottom: 1.5pt solid var(--ink); padding: 5pt 6pt; }
td { border-bottom: 0.75pt solid var(--rule); padding: 5pt 6pt; vertical-align: top; }
tbody tr:nth-child(even) td { background: #fafaf8; }

pre { background: var(--paper); border-left: 3pt solid var(--accent); padding: 10pt 12pt; margin: 8pt 0 12pt; white-space: pre-wrap; break-inside: avoid; font-family: "PF Sans", Arial, sans-serif; font-size: 9pt; line-height: 1.5; }
pre code { font: inherit; }
code { font-family: "PF Sans", Arial, sans-serif; font-size: 0.92em; background: var(--paper); padding: 0 2pt; }
blockquote { margin: 8pt 0 12pt; padding: 8pt 12pt; background: var(--accent-soft); border-radius: 2pt; }
blockquote p:last-child { margin: 0; }
hr { border: none; border-top: 0.75pt solid var(--rule); margin: 14pt 0; }

ol.refs { list-style: none; padding: 0; font-size: 8.5pt; line-height: 1.45; }
ol.refs li { display: grid; grid-template-columns: 34pt 1fr; gap: 6pt; padding: 5pt 0; border-bottom: 0.75pt solid var(--rule); break-inside: avoid; }
ol.refs .id { font-weight: 600; }
.tier { display: inline-block; font-size: 7pt; font-weight: 600; color: var(--amber); border: 0.75pt solid currentColor; border-radius: 2pt; padding: 0 3pt; margin-left: 4pt; }
`;

const md = new MarkdownIt({ html: false, linkify: true, typographer: true });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
// Source refs like [S012, S040] render small, as citations.
const cites = (html: string) => html.replace(/\[(S\d{3,}(?:, S\d{3,})*)\]/g, '<span class="cite">[$1]</span>');
// Markdown task items "[ ]" print as empty boxes, in lists and in table cells.
const boxes = (html: string) => html.replace(/<li>\[ \]\s*/g, '<li class="task"><span class="box"></span>').replace(/\[ \]/g, '<span class="box"></span>');
// The writer and the asset designer open with the title the page already prints.
const dropTitle = (m: string) => m.replace(/^\s*#{1,3} .*\n+/, "");
// Buyers never see internal Section ids: "SEC02" reads "Part 2".
function partNames(sections: RenderInput["sections"]) {
  const n = new Map(sections.map((s, i) => [s.section_id, i + 1]));
  return (m: string) => m.replace(/\bSEC\d{2,}\b/g, (id) => (n.has(id) ? `Part ${n.get(id)}` : id));
}

export function productMarkdown(i: RenderInput): string {
  const parts = partNames(i.sections);
  return [
    `# ${i.title}`,
    "",
    i.promise,
    "",
    ...i.sections.flatMap((s, n) => [`## Part ${n + 1}. ${s.title}`, "", parts(dropTitle(s.markdown)), ""]),
    ...i.assets.flatMap((a) => [`## ${a.title}`, "", parts(dropTitle(a.markdown)), ""]),
    "## References",
    "",
    ...i.references.map((r) => `- [${r.id}] ${r.title}${r.year ? ` (${r.year})` : ""}. ${r.kind}, tier ${r.tier}.${r.url ? ` ${r.url}` : ""}`),
    "",
  ].join("\n");
}

export function productHtml(i: RenderInput): string {
  const parts = partNames(i.sections);
  const render = (m: string) => boxes(cites(md.render(parts(dropTitle(m)))));
  const toc = [
    `<li class="group">Parts</li>`,
    ...i.sections.map((s, n) => `<li><span class="n">Part ${n + 1}</span><span>${esc(s.title)}</span></li>`),
    ...(i.assets.length ? [`<li class="group">Tools</li>`, ...i.assets.map((a, n) => `<li><span class="n">Tool ${n + 1}</span><span>${esc(a.title)}</span></li>`)] : []),
    `<li><span class="n"></span><span>References</span></li>`,
  ].join("");
  const body = [
    `<section class="cover"><div class="label">Follow-up kit</div><h1>${esc(i.title)}</h1><p class="promise">${esc(i.promise)}</p><div class="ledger"></div><div class="meta">${i.sections.length} parts · ${i.assets.length} tools · ${i.references.length} cited sources</div></section>`,
    `<section class="toc"><div class="opener"><div class="label">Inside</div></div><h2>What you will do</h2><ol class="toc">${toc}</ol></section>`,
    ...i.sections.map((s, n) => `<section class="chapter"><div class="opener"><div class="label">Part ${n + 1} of ${i.sections.length}</div></div><h2>${esc(s.title)}</h2>${render(s.markdown)}</section>`),
    ...i.assets.map(
      (a, n) =>
        `<section class="asset"><div class="opener"><div class="label">Tool ${n + 1} · print or copy</div></div><h2>${esc(a.title)}</h2>${a.csv ? `<p class="note">Spreadsheet version: assets/${esc(a.id)}.csv</p>` : ""}${render(a.markdown)}</section>`,
    ),
    `<section class="refs"><div class="opener"><div class="label">Sources</div></div><h2>References</h2><ol class="refs">${i.references
      .map((r) => `<li id="${r.id}"><span class="id">${r.id}</span><span>${esc(r.title)}${r.year ? ` (${r.year})` : ""}. ${esc(r.kind.replace(/_/g, " "))}<span class="tier">${r.tier}</span>${r.url ? `<br><a href="${esc(r.url)}">${esc(r.url)}</a>` : ""}</span></li>`)
      .join("")}</ol></section>`,
  ].join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(i.title)}</title><style>${fonts()}\n${CSS.replace("__TITLE__", JSON.stringify(i.title).replace(/</g, "\\3c "))}</style></head><body>${body}</body></html>`;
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
