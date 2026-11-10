import type { Activity } from "../server/api-types.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

type Block = { type?: string; name?: string; input?: unknown; text?: string };
type StreamEvent = {
  type?: string;
  message?: { content?: Block[] | string };
  is_error?: boolean;
  result?: unknown;
  subtype?: string;
  duration_ms?: number;
  total_cost_usd?: number;
};

// What an agent did, read from a `claude -p --output-format stream-json` file that may still
// be growing (a partial last line is ignored).
export function parseActivity(raw: string): Activity[] {
  const out: Activity[] = [];
  for (const line of raw.split("\n")) {
    let e: StreamEvent;
    try {
      e = JSON.parse(line) as StreamEvent;
    } catch {
      continue;
    }
    if (e.type === "assistant" && Array.isArray(e.message?.content)) {
      for (const b of e.message.content) {
        if (b.type === "tool_use" && b.name) out.push({ kind: "tool", name: b.name, input: clip(JSON.stringify(b.input ?? {}), 300) });
        else if (b.type === "text" && b.text?.trim()) out.push({ kind: "text", text: clip(b.text.trim(), 1000) });
      }
    } else if (e.type === "result") {
      out.push({
        kind: "result",
        ok: e.is_error !== true,
        ...(e.duration_ms !== undefined ? { seconds: Math.round(e.duration_ms / 100) / 10 } : {}),
        ...(e.total_cost_usd !== undefined ? { cost_usd: e.total_cost_usd } : {}),
        ...(e.is_error ? { error: clip(String(e.result ?? e.subtype ?? "error"), 500) } : {}),
      });
    }
  }
  return out;
}
