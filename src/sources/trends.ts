// Google Trends has no public API; the owner downloads CSVs from trends.google.com
// (multiTimeline.csv, relatedQueries.csv) and imports them here.

export type TrendsTimeline = {
  type: "timeline";
  period: string;
  terms: { term: string; geo?: string }[];
  points: { date: string; values: number[] }[];
};
export type TrendsRelated = {
  type: "related_queries";
  top: { query: string; value: number }[];
  rising: { query: string; growth: string }[];
};
export type Trends = TrendsTimeline | TrendsRelated;

function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

// "<1" means present but under one percent of the peak.
const value = (v: string) => (v.startsWith("<") ? 0.5 : Number(v));

export function parseTrendsCsv(text: string): Trends {
  const lines = text.replace(/^﻿/, "").replace(/\r/g, "").split("\n");
  const upper = lines.map((l) => cells(l)[0]?.toUpperCase());
  if (upper.includes("TOP") || upper.includes("RISING")) {
    const top: TrendsRelated["top"] = [];
    const rising: TrendsRelated["rising"] = [];
    let section: "top" | "rising" | undefined;
    for (const l of lines) {
      const [a = "", b = ""] = cells(l);
      if (a.toUpperCase() === "TOP") section = "top";
      else if (a.toUpperCase() === "RISING") section = "rising";
      else if (!a || !b) continue;
      else if (section === "top") top.push({ query: a, value: value(b) });
      else if (section === "rising") rising.push({ query: a, growth: b });
    }
    return { type: "related_queries", top, rising };
  }
  const headerAt = lines.findIndex((l) => /^"?(week|day|month|time|date)"?\s*,/i.test(l));
  if (headerAt < 0) throw new Error("not a Google Trends export: no Week/Day/Month/Time header and no TOP/RISING sections");
  const header = cells(lines[headerAt]!);
  const terms = header.slice(1).map((h) => {
    const m = /^(.*?):\s*\((.*)\)$/.exec(h);
    return m ? { term: m[1]!, geo: m[2]! } : { term: h };
  });
  const points = lines
    .slice(headerAt + 1)
    .map(cells)
    .filter((c) => c.length > 1 && c[0])
    .map(([date, ...vs]) => ({ date: date!, values: vs.map(value) }));
  if (points.some((p) => p.values.some((v) => !Number.isFinite(v)))) throw new Error("Google Trends export has non-numeric values");
  return { type: "timeline", period: header[0]!.toLowerCase(), terms, points };
}

// Plain summary a scorer can cite: average interest and the change from the first to the last year.
export function summarizeTimeline(t: TrendsTimeline) {
  return t.terms.map((term, i) => {
    const series = t.points.map((p) => p.values[i] ?? 0);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const n = Math.max(1, Math.round(series.length / 5));
    const first = avg(series.slice(0, n));
    const last = avg(series.slice(-n));
    return {
      ...term,
      average: Math.round(avg(series) * 10) / 10,
      peak_date: t.points[series.indexOf(Math.max(...series))]?.date,
      change_pct: first > 0 ? Math.round(((last - first) / first) * 100) : null,
    };
  });
}
