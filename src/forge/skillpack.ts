import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { SourceKind, TextSegment } from "../sources/model.ts";
import { SourceRegistry } from "../sources/store.ts";

// One technique, rule, or finding from a Source, with a verbatim quote and where it is.
export const KnowledgeItem = z.strictObject({
  id: z.string().regex(/^K\d{3,}$/),
  source_id: z.string().regex(/^S\d{3,}$/),
  locator: z.string().min(1),
  quote: z.string().min(25).max(1200),
  point: z.string().min(1),
  stance: z.enum(["supports", "qualifies", "contradicts"]).default("supports"),
  // Hash of the normalised source text the quote was found in, so drift is detectable.
  text_sha: z.string().length(16),
});
export type KnowledgeItem = z.infer<typeof KnowledgeItem>;

export type SourceType = "research" | "practitioner_written" | "practitioner_video" | "community";
export const SOURCE_TYPE: Record<SourceKind, SourceType> = {
  paper: "research",
  guideline: "research",
  dataset: "research",
  book: "practitioner_written",
  web_page: "practitioner_written",
  pdf_upload: "practitioner_written",
  video: "practitioner_video",
  community_post: "community",
  screenshot: "community",
};
// The owner's own framework (docs/sources/user-framework.md), listed as `owner_material` in a
// skill request. It is quoted like any Source, but it backs [USER] rules only: it never counts
// towards the sourcing bar or as research backing for an untagged rule.
export const OWNER_MATERIAL = "owner material";
export const isOwnerMaterial = (s: { found_via: readonly string[] }) => s.found_via.includes(OWNER_MATERIAL);

export const REQUIRED_TYPES: readonly SourceType[] = ["research", "practitioner_written", "practitioner_video"];

export type Rule = { id: string; title: string; text: string; evidence: string[]; tags: ("USER" | "HOUSE")[] };

// Rules are "### R<n>. Title" headings under "## Rules", each ending with an "Evidence:" line.
export function parseRules(body: string): Rule[] {
  const section = /^## Rules\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(body)?.[1] ?? "";
  const rules: Rule[] = [];
  const re = /^### (R\d+)\.\s+(.+)$([\s\S]*?)(?=^### |(?![\s\S]))/gm;
  for (const m of section.matchAll(re)) {
    const block = m[3]!;
    const ev = /^Evidence:\s*(.+)$/m.exec(block)?.[1] ?? "";
    rules.push({
      id: m[1]!,
      title: m[2]!.trim(),
      text: block.replace(/^Evidence:.*$/m, "").trim(),
      evidence: [...ev.matchAll(/\bK\d{3,}\b/g)].map((x) => x[0]),
      tags: [...ev.matchAll(/\[(USER|HOUSE)\]/g)].map((x) => x[1] as "USER" | "HOUSE"),
    });
  }
  return rules;
}

export const forgeTextDir = (workspace: string, skill: string) => join(workspace, "forge", skill, "text");

export function skillRegistry(root: string, workspace: string, skill: string): SourceRegistry {
  return new SourceRegistry(join(root, "skills", skill), { file: "source-pack.json", textDir: forgeTextDir(workspace, skill) });
}

// Eval cases name Sources and Knowledge Items of a Skill by id. A new generation reuses those ids
// for other content, so the generation the cases were written against is frozen here on publish.
export const evalFixtureDir = (root: string, skill: string) => join(root, "evals", "fixtures", skill);
export const evalFixtureTextDir = (workspace: string, skill: string) => join(workspace, "eval-fixtures", skill, "text");

// Where eval cases read a Skill's pack from: the frozen generation if there is one, else the published Skill.
export function evalPack(root: string, workspace: string, skill: string): { dir: string; registry: SourceRegistry } {
  const frozen = evalFixtureDir(root, skill);
  if (!existsSync(join(frozen, "source-pack.json"))) return { dir: join(root, "skills", skill), registry: skillRegistry(root, workspace, skill) };
  return { dir: frozen, registry: new SourceRegistry(frozen, { file: "source-pack.json", textDir: evalFixtureTextDir(workspace, skill) }) };
}

export function loadKnowledge(skillDir: string): KnowledgeItem[] {
  const f = join(skillDir, "knowledge.json");
  return existsSync(f) ? z.array(KnowledgeItem).parse(JSON.parse(readFileSync(f, "utf8"))) : [];
}

export function saveKnowledge(skillDir: string, items: readonly KnowledgeItem[]) {
  writeFileSync(join(skillDir, "knowledge.json"), `${JSON.stringify(items, null, 2)}\n`);
}

// --- Verbatim quote matching ----------------------------------------------------------
// Both sides go through the same normalisation: Unicode compatibility forms (PDF ligatures),
// straight quotes and dashes, soft hyphens, line-break hyphenation, and whitespace runs.
export function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/­/g, "")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/(\p{L})-\s+(\p{Ll})/gu, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

export const textSha = (segments: readonly TextSegment[]) =>
  createHash("sha256")
    .update(normalize(segments.map((s) => s.text).join("\n")))
    .digest("hex")
    .slice(0, 16);

export type QuoteHit = { locator: string; quote: string };

// Finds the quote in the Source text; the locator spans segments when the quote does.
export function findQuote(segments: readonly TextSegment[], quote: string): QuoteHit | undefined {
  const q = normalize(quote).replace(/^["']|["']$/g, "");
  if (q.length < 25) return undefined;
  const parts = segments.map((s) => normalize(s.text));
  const joined = parts.join(" ");
  const at = joined.indexOf(q);
  if (at < 0) return undefined;
  let pos = 0;
  let start = -1;
  let end = -1;
  for (let i = 0; i < parts.length; i++) {
    const segEnd = pos + parts[i]!.length;
    if (start < 0 && at < segEnd + 1) start = i;
    if (at + q.length <= segEnd + 1) {
      end = i;
      break;
    }
    pos = segEnd + 1;
  }
  const a = segments[start]!.locator;
  const b = segments[end]!.locator;
  return { locator: a === b ? a : `${a} to ${b}`, quote: q };
}
