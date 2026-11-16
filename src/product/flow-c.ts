import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { CheckFn, ScriptFn } from "../core/registry.ts";
import { renderSourceText } from "../forge/flow-s.ts";
import { findQuote } from "../forge/skillpack.ts";
import { loadSourceKeys, sourceHttp, type SourceKeys } from "../sources/config.ts";
import { fetchFullText, searchScholarly } from "../sources/gather.ts";
import type { Http } from "../sources/http.ts";
import { isMarketplaceUrl } from "../sources/marketplaces.ts";
import type { Source } from "../sources/model.ts";
import type { ScholarlyDb } from "../sources/scholarly.ts";
import { SourceRegistry } from "../sources/store.ts";
import { fetchWebPage, webCandidate } from "../sources/web.ts";
import { Blueprint } from "../schemas/flow-b.ts";
import { ClaimsTable, EditedSection, FactCheckReport, ResearchBrief, WebSources } from "../schemas/flow-c.ts";
import { VettedSourcePack } from "../schemas/forge.ts";
import { renderProduct } from "../export/render.ts";

// Flow C scripts. One Source registry per Product (workspace/products/<id>/research) so a
// Section rerun reuses what earlier Sections found. Scripts do the deterministic work: queries,
// fetching texts, checking quotes word for word, enforcing the tier rule, and rendering.

export const BUILD = {
  dbs: ["openalex", "europepmc", "crossref"] as ScholarlyDb[],
  per_query: 5,
  fulltext_per_section: 8,
  texts_per_section: 16,
} as const;

const T5_CANNOT_BACK = new Set(["fact", "number", "causal"]);
const RunInput = z.strictObject({ product: z.string().regex(/^CT\d{2,}$/), title: z.string().min(1).optional() });

export type BuildEnv = { workspace: string; http?: () => Http; keys?: () => SourceKeys; chrome?: string };
type Work = { work_dir: string; product_dir: string };
const registryAt = (work: string) => new SourceRegistry(work, { file: "sources.json", textDir: join(work, "text") });
const err = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200);
const brief = (s: Source) => ({ id: s.id, title: s.title, kind: s.kind, tier: s.tier.tier, year: s.year ?? null, url: s.ids.url ?? (s.ids.doi ? `https://doi.org/${s.ids.doi}` : null) });

// Papers with no open-access text still carry an abstract; it is a real passage of the Source
// and may back a claim, labelled as the abstract.
function ensureText(reg: SourceRegistry, s: Source) {
  if (reg.text(s.id) || !s.abstract) return;
  reg.saveText({ source_id: s.id, origin: "abstract (no open-access full text)", segments: [{ locator: "abstract", text: s.abstract }] });
}

export function flowCScripts(env: BuildEnv): Record<string, ScriptFn> {
  const keys = env.keys ?? (() => loadSourceKeys());
  const http = env.http ?? (() => sourceHttp(keys(), join(env.workspace, "cache", "http")));

  return {
    flowCLoad: (inputs) => {
      const { product, title } = RunInput.parse(inputs["run-input.json"]);
      const productDir = join(env.workspace, "products", product);
      const file = join(productDir, "blueprint.json");
      if (!existsSync(file)) throw new Error(`no approved Blueprint for ${product}: run Flow B first (${file})`);
      const { sections, cut_list, ...charter } = Blueprint.parse((JSON.parse(readFileSync(file, "utf8")) as { blueprint: unknown }).blueprint);
      const work = join(productDir, "research");
      mkdirSync(work, { recursive: true });
      registryAt(work).save();
      return { work: { work_dir: work, product_dir: productDir }, title: title ?? product, charter: { ...charter, cut_list }, sections };
    },

    // Runs the brief's scholarly and counter-evidence queries, fetches open-access text for the
    // newest papers, and keeps the abstract for the rest.
    flowCSearch: async (inputs) => {
      const work = inputs["work.json"] as Work;
      const b = ResearchBrief.parse(inputs["research-brief.json"]);
      const reg = registryAt(work.work_dir);
      const o = { limit: BUILD.per_query, contactEmail: keys().contactEmail, dbs: BUILD.dbs };
      const ids = new Set<string>();
      const errors: string[] = [];
      for (const q of [...b.scholarly_queries.map((x) => x.query), ...b.counter_queries.map((x) => x.query)]) {
        try {
          const r = await searchScholarly(http(), reg, q, o);
          r.ids.forEach((id) => ids.add(id));
          errors.push(...r.errors.map((e) => `${e.db} "${q}": ${err(e.error)}`));
        } catch (e) {
          errors.push(`"${q}": ${err(e)}`);
        }
      }
      const papers = [...ids].map((id) => reg.get(id)!).filter((s) => s.kind === "paper" && !reg.text(s.id));
      papers.sort((a, z2) => (z2.year ?? 0) - (a.year ?? 0));
      for (const s of papers.slice(0, BUILD.fulltext_per_section)) {
        try {
          await fetchFullText(http(), reg, s.id, o);
        } catch (e) {
          errors.push(`${s.id} full text: ${err(e)}`);
        }
      }
      for (const id of ids) ensureText(reg, reg.get(id)!);
      reg.save();
      return { source_ids: [...ids], errors };
    },

    // Opens every page web-researcher cites and keeps only quotes found word for word.
    flowCGatherWeb: async (inputs) => {
      const work = inputs["work.json"] as Work;
      const found = WebSources.parse(inputs["web-sources.json"]);
      const reg = registryAt(work.work_dir);
      const ids: string[] = [];
      const dropped: { what: string; reason: string }[] = [];
      for (const p of found.pages) {
        if (isMarketplaceUrl(p.url)) {
          dropped.push({ what: p.url, reason: "marketplace pages are never opened by scripts" });
          continue;
        }
        try {
          const page = await fetchWebPage(http(), p.url);
          if (!page.segments.length) throw new Error("no text found");
          const { id } = reg.add(webCandidate(page, `web-researcher: ${p.why}`, p.kind));
          reg.saveText({ source_id: id, origin: p.url, segments: page.segments });
          const kept = p.quotes.filter((q) => findQuote(page.segments, q));
          for (const q of p.quotes.filter((x) => !kept.includes(x))) dropped.push({ what: `${p.url} "${q.slice(0, 60)}…"`, reason: "quote not found word for word" });
          if (kept.length) ids.push(id);
        } catch (e) {
          dropped.push({ what: p.url, reason: err(e) });
        }
      }
      reg.save();
      return { source_ids: ids, dropped, gaps: found.gaps };
    },

    // The Section's Sources with text, as one file each for the evidence-synthesizer.
    flowCPack: (inputs) => {
      const work = inputs["work.json"] as Work;
      const reg = registryAt(work.work_dir);
      const wanted = [...new Set([...(inputs["search.json"] as { source_ids: string[] }).source_ids, ...(inputs["web.json"] as { source_ids: string[] }).source_ids])];
      const withText = wanted.map((id) => reg.get(id)!).filter((s) => s && !s.excluded_reason && reg.text(s.id));
      // Full texts and stronger tiers first, then newest.
      const rank = (s: Source) => (reg.text(s.id)!.segments.length > 1 ? 0 : 1) * 10 + Number(s.tier.tier.slice(1));
      withText.sort((a, b) => rank(a) - rank(b) || (b.year ?? 0) - (a.year ?? 0));
      const pack = withText.slice(0, BUILD.texts_per_section);
      return { pack, sources: pack.map(brief), texts: Object.fromEntries(pack.map((s) => [`${s.id}.md`, renderSourceText(s, reg.text(s.id)!)])) };
    },

    // ADR 0002 amendment: the source-vetter's tier replaces a script tier. An exclusion applies
    // to this Section only, so the Product registry keeps the Source for other Sections.
    flowCApplyVetting: (inputs) => {
      const work = inputs["work.json"] as Work;
      const vetted = VettedSourcePack.parse(inputs["vetted-source-pack.json"]);
      const reg = registryAt(work.work_dir);
      const packed = (inputs["pack.json"] as { pack: { id: string }[] }).pack.map((s) => s.id);
      const decided = new Map(vetted.decisions.filter((d) => packed.includes(d.source_id)).map((d) => [d.source_id, d]));
      for (const d of decided.values()) reg.setTier(d.source_id, { tier: d.tier, reason: d.reason, by: "vetter" });
      reg.save();
      const kept = packed.filter((id) => decided.get(id)?.decision !== "exclude").map((id) => reg.get(id)!);
      return {
        sources: kept.map(brief),
        texts: Object.fromEntries(kept.map((s) => [`${s.id}.md`, renderSourceText(s, reg.text(s.id)!)])),
        excluded: [...decided.values()].filter((d) => d.decision === "exclude").map((d) => ({ source_id: d.source_id, reason: d.reason })),
        unvetted: kept.filter((s) => s.tier.by === "heuristic").map((s) => s.id),
        gaps: vetted.gaps,
      };
    },

    // Keeps support quotes found word for word; a T5 Source never backs a fact, number or causal
    // claim (ADR 0002); a claim left with no support is dropped.
    flowCCheckClaims: (inputs) => {
      const work = inputs["work.json"] as Work;
      const table = ClaimsTable.parse(inputs["claims-table.json"]);
      const reg = registryAt(work.work_dir);
      const dropped: { claim_id: string; what: string; reason: string }[] = [];
      const claims = table.claims.flatMap((c) => {
        const support = c.support.filter((s) => {
          const src = reg.get(s.source_id);
          const t = reg.text(s.source_id);
          const why = !src ? "not a Source" : !t ? "no stored text" : !findQuote(t.segments, s.quote) ? "quote not found word for word" : T5_CANNOT_BACK.has(c.kind) && src.tier.tier === "T5" ? "T5 Sources never back a factual claim" : src.tier.by === "heuristic" ? "tier is still a heuristic guess; the source-vetter or owner must confirm it (ADR 0002)" : null;
          if (why) dropped.push({ claim_id: c.id, what: s.source_id, reason: why });
          return !why;
        });
        if (!support.length) {
          dropped.push({ claim_id: c.id, what: c.claim, reason: "no verified support left; claim dropped" });
          return [];
        }
        return [{ ...c, support }];
      });
      return { claims_table: { ...table, claims }, dropped };
    },

    // The edited Section may use only claims in the checked table; the markers become Source refs.
    flowCFinishSection: (inputs) => {
      const edited = EditedSection.parse(inputs["edited-section.json"]);
      const table = (inputs["claims.json"] as { claims_table: z.infer<typeof ClaimsTable> }).claims_table;
      const known = new Map(table.claims.map((c) => [c.id, c]));
      const used = [...new Set(edited.markdown.match(/\[C\d{2,}\]/g) ?? [])].map((m) => m.slice(1, -1));
      const unknown = used.filter((id) => !known.has(id));
      if (unknown.length) throw new Error(`${edited.section_id} uses claims not in its checked claims table: ${unknown.join(", ")}`);
      const markdown = edited.markdown.replace(/\[(C\d{2,})\]/g, (_, id: string) => `[${[...new Set(known.get(id)!.support.map((s) => s.source_id))].join(", ")}]`);
      return { section_id: edited.section_id, title: edited.title, markdown, source_ids: [...new Set(used.flatMap((id) => known.get(id)!.support.map((s) => s.source_id)))] };
    },

    // The finished Sections as one Markdown file each, for asset-designer.
    flowCSectionFiles: (inputs) =>
      Object.fromEntries((inputs["sections.json"] as { finish: { section_id: string; title: string; markdown: string } }[]).map(({ finish: f }) => [`${f.section_id}.md`, `# ${f.title}\n\n${f.markdown}\n`])),

    // Markdown -> HTML + CSS -> PDF (owner U3), with assets and a references list.
    flowCAssemble: async (inputs) => {
      const work = inputs["work.json"] as Work;
      const reg = registryAt(work.work_dir);
      const charter = inputs["charter.json"] as { promise: { sentence: string }; topic_id: string };
      const sections = (inputs["sections.json"] as { finish: { section_id: string; title: string; markdown: string; source_ids: string[] } }[]).map((x) => x.finish);
      const assets = (inputs["assets.json"] as { assets: { id: string; title: string; markdown: string; csv: string | null }[] }).assets;
      const cited = [...new Set(sections.flatMap((s) => s.source_ids))].sort().map((id) => reg.get(id)!);
      const out = await renderProduct({
        dir: join(work.product_dir, "build"),
        title: String(inputs["title.json"] ?? charter.topic_id),
        promise: charter.promise.sentence,
        sections,
        assets,
        references: cited.map(brief),
        chrome: env.chrome,
      });
      return { ...out, sections: sections.length, assets: assets.length, references: cited.length };
    },
  };
}

// fact-check-protocol R4 and R10: the action follows the verdict, and no verdict but
// "unsupported" stands without the passage that decides it.
const FIXES: Record<string, string[]> = {
  supported: ["keep"],
  partly_supported: ["rewrite", "soften", "remove"],
  contradicted: ["rewrite", "remove"],
  unsupported: ["remove"],
};

export const flowCChecks: Record<string, CheckFn> = {
  factCheckConsistent: (out) => {
    const r = FactCheckReport.safeParse(out);
    if (!r.success) return ["not a FactCheckReport"];
    return r.data.checks.flatMap((c, i) => {
      const at = `check ${i + 1} (${c.claim_id ?? "no marker"})`;
      const rewrites = c.fix === "rewrite" || c.fix === "soften";
      return [
        ...(FIXES[c.verdict]!.includes(c.fix) ? [] : [`${at}: ${c.verdict} cannot take fix ${c.fix}; use ${FIXES[c.verdict]!.join(" or ")}`]),
        ...(c.verdict !== "unsupported" && !c.passage ? [`${at}: ${c.verdict} needs the deciding passage copied word for word`] : []),
        ...(rewrites && !c.suggested ? [`${at}: ${c.fix} needs the suggested sentence`] : []),
        ...(!rewrites && c.suggested ? [`${at}: suggested wording only goes with rewrite or soften`] : []),
      ];
    });
  },
};
