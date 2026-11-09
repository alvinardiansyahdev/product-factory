import type { ToolVersion } from "./model.ts";

// Deterministic keyword search over a Tool's name, purpose, tags, and input/output field names.
// The score is the idf-weighted share of the query's terms that a Tool covers, so it lies in
// [0, 1] and one threshold (CLOSE_MATCH) can decide "this already exists".
export const CLOSE_MATCH = 0.5;

const STOP = new Set("a an and the of to for in on with from by into is are be it its this that as at or each per".split(" "));

export function terms(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
}

function schemaFields(schema: Record<string, unknown>): string[] {
  const props = schema.properties;
  return props && typeof props === "object" ? Object.keys(props) : [];
}

export function toolTerms(v: Pick<ToolVersion, "manifest">): Set<string> {
  const m = v.manifest;
  return new Set(terms([m.name, m.purpose, ...m.tags, ...schemaFields(m.input_schema), ...schemaFields(m.output_schema)].join(" ")));
}

export type Match<T> = { item: T; score: number };

export function rank<T extends Pick<ToolVersion, "manifest">>(need: string, items: T[]): Match<T>[] {
  const query = [...new Set(terms(need))];
  if (query.length === 0 || items.length === 0) return [];
  const docs = items.map(toolTerms);
  const idf = (t: string) => Math.log(1 + (items.length + 1) / (docs.filter((d) => d.has(t)).length + 0.5));
  const total = query.reduce((s, t) => s + idf(t), 0);
  return items
    .map((item, i) => ({ item, score: query.filter((t) => docs[i]!.has(t)).reduce((s, t) => s + idf(t), 0) / total }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.item.manifest.name.localeCompare(b.item.manifest.name));
}
