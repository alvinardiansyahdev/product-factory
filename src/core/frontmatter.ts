import { parse } from "yaml";

export type Document = { front: unknown; body: string };

const FENCE = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/;

export function parseFrontmatter(text: string, path: string): Document {
  const match = FENCE.exec(text);
  if (!match) throw new Error(`${path}: missing YAML frontmatter`);
  return { front: parse(match[1] ?? ""), body: (match[2] ?? "").trim() };
}
