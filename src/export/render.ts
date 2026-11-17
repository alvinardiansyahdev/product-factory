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

// Print design: docs/design/product-pdf.md (airmail ledger). The airmail band is the motif,
// postmark red the one accent, Source Serif for letters and Inter for form-like parts.
const CSS = `
@page { size: A4; margin: 20mm 20mm 22mm; background: #f7f2e8;
  @bottom-left { content: __TITLE__; font-family: "PF Sans", Arial, sans-serif; font-size: 7pt; color: #5a6070; }
  @bottom-right { content: counter(page); font-family: "PF Sans", Arial, sans-serif; font-size: 7pt; color: #5a6070; } }
@page :first { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
:root { --paper: #f7f2e8; --card: #fffdf8; --ink: #1f2a44; --muted: #5a6070; --rule: #d8cfbd; --red: #b42a22; --blue: #28467f;
  --band: repeating-linear-gradient(135deg, var(--red) 0 5mm, var(--paper) 5mm 7.5mm, var(--blue) 7.5mm 12.5mm, var(--paper) 12.5mm 15mm); }
html { font-family: "PF Serif", Georgia, serif; font-size: 10.5pt; line-height: 1.6; color: var(--ink); background: var(--paper); }
body { margin: 0; }
h1, h2, h3 { font-family: "PF Serif", Georgia, serif; font-weight: 600; letter-spacing: -0.01em; }
h4, .label, table, .cite, .note, ol.toc, ol.refs, .pm, .stamp { font-family: "PF Sans", Arial, sans-serif; }
h2 { font-size: 24pt; line-height: 1.15; margin: 0; }
h3 { font-size: 13pt; margin: 20pt 0 6pt; break-after: avoid; }
h4 { font-size: 10pt; font-weight: 600; margin: 12pt 0 4pt; break-after: avoid; }
p { margin: 0 0 8pt; orphans: 3; widows: 3; }
strong { font-weight: 600; }
a { color: var(--ink); text-decoration: underline; text-decoration-color: var(--rule); word-break: break-all; }
.label { font-size: 7.5pt; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
.band { height: 4mm; background: var(--band); }

.cover { height: 297mm; box-sizing: border-box; display: flex; flex-direction: column; break-after: page; }
.cover .band { height: 9mm; }
.cover .body { flex: 1; padding: 34mm 24mm 22mm; display: flex; flex-direction: column; }
.cover h1 { font-size: 40pt; line-height: 1.06; margin: 8pt 0 16pt; max-width: 150mm; }
.cover .promise { font-size: 12pt; line-height: 1.6; color: var(--muted); max-width: 132mm; margin: 0; }
.cover .post { margin-top: auto; display: flex; align-items: center; gap: 8mm; }
.stamp { width: 36mm; height: 36mm; border-radius: 50%; border: 1.6pt solid var(--red); box-shadow: inset 0 0 0 2.2mm var(--paper), inset 0 0 0 2.6mm var(--red); color: var(--red);
  display: flex; flex-direction: column; align-items: center; justify-content: center; transform: rotate(-7deg); text-align: center; line-height: 1.25; }
.stamp b { font-size: 9pt; letter-spacing: 0.06em; text-transform: uppercase; }
.stamp span { font-size: 7.5pt; }
.cover .waves { width: 60mm; height: 18mm; }
.cover .to { font-family: "PF Sans", Arial, sans-serif; font-size: 8.5pt; color: var(--muted); border-top: 0.75pt solid var(--rule); padding-top: 6pt; margin-top: 10mm; }

section.toc { break-after: page; }
ol.toc { list-style: none; padding: 0; margin: 12pt 0 0; }
ol.toc li { display: grid; grid-template-columns: 22mm 1fr; align-items: baseline; padding: 7pt 0; border-bottom: 0.75pt solid var(--rule); font-family: "PF Serif", Georgia, serif; font-size: 11.5pt; }
ol.toc .n { font-family: "PF Sans", Arial, sans-serif; font-size: 18pt; font-weight: 600; color: var(--red); font-variant-numeric: tabular-nums; }
ol.toc li.group { display: block; margin-top: 16pt; border-bottom: 1.2pt solid var(--ink); padding-bottom: 4pt; }

section.chapter, section.asset, section.refs, section.toc { break-before: page; }
.opener { margin-bottom: 16pt; }
.opener .head { display: grid; grid-template-columns: 24mm 1fr; gap: 6mm; align-items: center; margin-top: 10mm; }
.pm { width: 22mm; height: 22mm; border-radius: 50%; border: 1.4pt solid var(--red); color: var(--red); display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; transform: rotate(-7deg); }
.pm span { font-size: 6.5pt; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
.pm b { font-size: 20pt; font-weight: 700; margin: 1.5pt 0; }
section.asset .opener .band { height: 0; border-top: 1.2pt dashed var(--ink); background: none; }
.note { font-size: 8.5pt; color: var(--muted); margin: 6pt 0 0; }

.cite { font-family: "PF Sans", Arial, sans-serif; font-size: 6.8pt; color: var(--muted); white-space: nowrap; }
ul, ol { padding-left: 16pt; margin: 0 0 8pt; }
li { margin-bottom: 3pt; }
li::marker { color: var(--muted); font-family: "PF Sans", Arial, sans-serif; font-size: 0.9em; }
li.task { list-style: none; margin-left: -16pt; padding-left: 18pt; text-indent: -18pt; }
.box { display: inline-block; width: 9pt; height: 9pt; border: 1.1pt solid var(--red); margin-right: 8pt; vertical-align: -1pt; text-indent: 0; }

table { border-collapse: collapse; width: 100%; font-size: 8.8pt; line-height: 1.4; margin: 10pt 0 14pt; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { text-align: left; font-weight: 600; border-bottom: 1.2pt solid var(--ink); padding: 5pt 6pt; }
td { border-bottom: 0.75pt solid var(--rule); padding: 5pt 6pt; vertical-align: top; }

pre { position: relative; background: var(--card); border: 0.75pt solid var(--rule); padding: 16pt 14pt 12pt; margin: 14pt 0 14pt; white-space: pre-wrap; break-inside: avoid;
  font-family: "PF Serif", Georgia, serif; font-size: 9.8pt; line-height: 1.55; }
pre::before { content: "Copy this"; position: absolute; top: -6pt; left: 10pt; background: var(--red); color: #fff; font-family: "PF Sans", Arial, sans-serif; font-size: 6.8pt; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; padding: 1.5pt 5pt; }
pre code { font: inherit; }
code { font-family: "PF Sans", Arial, sans-serif; font-size: 0.9em; background: var(--card); padding: 0 2pt; }
blockquote { margin: 10pt 0 12pt; padding: 8pt 12pt; background: var(--card); border: 0.75pt solid var(--rule); }
blockquote p:last-child { margin: 0; }
hr { border: none; border-top: 0.75pt solid var(--rule); margin: 14pt 0; }

ol.refs { list-style: none; padding: 0; font-size: 8.3pt; line-height: 1.45; }
ol.refs li { display: grid; grid-template-columns: 12mm 1fr 9mm; gap: 6pt; padding: 5pt 0; border-bottom: 0.75pt solid var(--rule); break-inside: avoid; }
ol.refs .id { font-weight: 600; }
.tier { justify-self: end; align-self: start; font-size: 6.8pt; font-weight: 600; color: var(--red); border: 0.9pt solid currentColor; border-radius: 50%; width: 6.5mm; height: 6.5mm; display: flex; align-items: center; justify-content: center; }
`;

// Postmark cancellation lines beside the cover stamp.
const WAVES = `<svg class="waves" viewBox="0 0 120 36" fill="none" stroke="#b42a22" stroke-width="1.4" aria-hidden="true">${[6, 14, 22, 30]
  .map((y) => `<path d="M0 ${y} q7.5 -5 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0"/>`)
  .join("")}</svg>`;

const md = new MarkdownIt({ html: false, linkify: true, typographer: true });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
// Source refs like [S012, S040] render small, as citations.
const cites = (html: string) => html.replace(/\[(S\d{3,}(?:, S\d{3,})*)\]/g, '<span class="cite">[$1]</span>');
// Markdown task items "[ ]" print as empty boxes, in lists and in table cells.
const boxes = (html: string) => html.replace(/<li>\[ \]\s*/g, '<li class="task"><span class="box"></span>').replace(/\[ \]/g, '<span class="box"></span>');
// The writer and the asset designer open with the title the page already prints.
const dropTitle = (m: string) => m.replace(/^\s*#{1,3} .*\n+/, "");
// Buyers never see internal ids: "SEC02" reads "Part 2" and "A02" reads "Tool 2".
function partNames(sections: RenderInput["sections"], assets: RenderInput["assets"]) {
  const n = new Map([...sections.map((s, i) => [s.section_id, `Part ${i + 1}`] as const), ...assets.map((a, i) => [a.id, `Tool ${i + 1}`] as const)]);
  return (m: string) => m.replace(/\b(SEC|A)\d{2,}\b/g, (id) => n.get(id) ?? id);
}

export function productMarkdown(i: RenderInput): string {
  const parts = partNames(i.sections, i.assets);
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
  const parts = partNames(i.sections, i.assets);
  const render = (m: string) => boxes(cites(md.render(parts(dropTitle(m)))));
  const toc = [
    `<li class="group label">Parts</li>`,
    ...i.sections.map((s, n) => `<li><span class="n">${String(n + 1).padStart(2, "0")}</span><span>${esc(s.title)}</span></li>`),
    ...(i.assets.length ? [`<li class="group label">Tools</li>`, ...i.assets.map((a, n) => `<li><span class="n">T${n + 1}</span><span>${esc(a.title)}</span></li>`)] : []),
  ].join("");
  const opener = (kind: string, n: number, of: number, title: string) =>
    `<div class="opener"><div class="band"></div><div class="head"><div class="pm"><span>${kind}</span><b>${n}</b><span>of ${of}</span></div><h2>${esc(title)}</h2></div></div>`;
  const body = [
    `<section class="cover"><div class="band"></div><div class="body"><div class="label">Follow-up kit</div><h1>${esc(i.title)}</h1><p class="promise">${esc(i.promise)}</p><div class="post"><div class="stamp"><b>${i.sections.length} parts</b><span>${i.assets.length} tools</span><span>${i.references.length} sources</span></div>${WAVES}</div></div><div class="band"></div></section>`,
    `<section class="toc"><div class="opener"><div class="band"></div></div><div class="label">Inside</div><h2>What you will do</h2><ol class="toc">${toc}</ol></section>`,
    ...i.sections.map((s, n) => `<section class="chapter">${opener("Part", n + 1, i.sections.length, s.title)}${render(s.markdown)}</section>`),
    ...i.assets.map(
      (a, n) => `<section class="asset">${opener("Tool", n + 1, i.assets.length, a.title)}<p class="note">Print it, or copy it into your notes.${a.csv ? ` Spreadsheet version: assets/${esc(a.id)}.csv` : ""}</p>${render(a.markdown)}</section>`,
    ),
    `<section class="refs"><div class="opener"><div class="band"></div></div><div class="label">Sources</div><h2>References</h2><ol class="refs">${i.references
      .map((r) => `<li id="${r.id}"><span class="id">${r.id}</span><span>${esc(r.title)}${r.year ? ` (${r.year})` : ""}. ${esc(r.kind.replace(/_/g, " "))}.${r.url ? `<br><a href="${esc(r.url)}">${esc(r.url)}</a>` : ""}</span><span class="tier">${r.tier}</span></li>`)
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
