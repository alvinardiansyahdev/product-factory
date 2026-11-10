import MarkdownIt from "markdown-it";
import { useEffect, useState, type ReactNode } from "react";

const md = new MarkdownIt({ html: false, linkify: true, breaks: false });
const defaultLink = md.renderer.rules.link_open ?? ((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts));
md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
  tokens[idx]!.attrSet("target", "_blank");
  tokens[idx]!.attrSet("rel", "noreferrer");
  return defaultLink(tokens, idx, opts, env, self);
};

export function Markdown({ text }: { text: string }) {
  return <div className="prose" dangerouslySetInnerHTML={{ __html: md.render(text) }} />;
}

export type IconName = "done" | "running" | "gate" | "failed" | "pending" | "sun" | "moon" | "tool" | "say" | "finish" | "back" | "plus" | "runs" | "evals";

const PATHS: Record<IconName, ReactNode> = {
  done: <path d="M4 10.5 8 14.5 16 6" />,
  running: <path d="M10 3a7 7 0 1 1-7 7" />,
  gate: <path d="M10 2.5 17.5 10 10 17.5 2.5 10Z" />,
  failed: <path d="M5 5l10 10M15 5 5 15" />,
  pending: <circle cx="10" cy="10" r="5.5" />,
  sun: (
    <>
      <circle cx="10" cy="10" r="3.5" />
      <path d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4" />
    </>
  ),
  moon: <path d="M16 12.5A6.5 6.5 0 0 1 7.5 4a6.5 6.5 0 1 0 8.5 8.5Z" />,
  tool: <path d="M12.5 3.5a3.5 3.5 0 0 0-3.2 4.9L3.5 14.2l2.3 2.3 5.8-5.8a3.5 3.5 0 0 0 4.9-3.2l-2.1 2.1-2.4-.6-.6-2.4Z" />,
  say: <path d="M3.5 4.5h13v8.5h-7l-4 3v-3h-2Z" />,
  finish: <path d="M5 17V3.5h9l-2 3.5 2 3.5H5" />,
  back: <path d="M12 4.5 6.5 10l5.5 5.5" />,
  plus: <path d="M10 4v12M4 10h12" />,
  runs: <path d="M4 5.5h12M4 10h12M4 14.5h8" />,
  evals: <path d="M5.5 3.5h9v13h-9ZM8 10l1.6 1.6L12.5 8.5" />,
};

export function Icon({ name, label }: { name: IconName; label?: string }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {PATHS[name]}
    </svg>
  );
}

const STATE_TEXT: Record<string, string> = {
  waiting_for_gate: "needs you",
  awaiting_approval: "needs you",
  running: "running",
  done: "done",
  failed: "failed",
  paused: "paused",
  pending: "not started",
  draft: "draft",
  stable: "stable",
  rejected: "rejected",
};
const STATE_ICON: Record<string, IconName> = { waiting_for_gate: "gate", awaiting_approval: "gate", running: "running", done: "done", failed: "failed", paused: "pending", pending: "pending" };

export function StateBadge({ state }: { state: string }) {
  const icon = STATE_ICON[state];
  return (
    <span className={`badge s-${state}`} data-state={state}>
      {icon && <Icon name={icon} />}
      {STATE_TEXT[state] ?? state.replace(/_/g, " ")}
    </span>
  );
}

export function useNow(intervalMs = 1000, active = true): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, active]);
  return now;
}

export function duration(ms: number): string {
  if (ms < 1000) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export const humanize = (key: string) => {
  const t = key.replace(/[_-]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const HEADING_KEYS = ["title", "name", "headline"];
const isLongText = (s: string) => s.length > 140 || s.includes("\n") || /(^|\s)[#*_`>-]\s?/.test(s);

// Agent output and gate content as a readable document instead of JSON.
export function DocumentView({ value, depth = 0 }: { value: unknown; depth?: number }): ReactNode {
  if (value === null || value === undefined || value === "") return <span className="muted">none</span>;
  if (typeof value === "string") return isLongText(value) ? <Markdown text={value} /> : <span>{value}</span>;
  if (typeof value !== "object") return <span className="mono">{String(value)}</span>;
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="muted">none</span>;
    if (value.every((v) => v === null || typeof v !== "object")) {
      return (
        <ul className="doc-list">
          {value.map((v, i) => (
            <li key={i}>
              <DocumentView value={v} depth={depth + 1} />
            </li>
          ))}
        </ul>
      );
    }
    return (
      <ol className="doc-items">
        {value.map((v, i) => (
          <li key={i} className="doc-item">
            <DocumentView value={v} depth={depth + 1} />
          </li>
        ))}
      </ol>
    );
  }
  const entries = Object.entries(value);
  const heading = entries.find(([k, v]) => HEADING_KEYS.includes(k) && typeof v === "string");
  const rest = entries.filter((e) => e !== heading);
  const H = depth === 0 ? "h3" : "h4";
  return (
    <div className="doc">
      {heading && <H className="doc-heading">{heading[1] as string}</H>}
      {rest.length > 0 && (
        <dl className="doc-fields">
          {rest.map(([k, v]) => (
            <div key={k} className="doc-field">
              <dt>{humanize(k)}</dt>
              <dd>
                <DocumentView value={v} depth={depth + 1} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

const blankLike = (v: unknown): unknown =>
  typeof v === "string" ? "" : typeof v === "number" ? 0 : typeof v === "boolean" ? false : Array.isArray(v) ? [] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blankLike(x)])) : null;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// A form for any JSON value: text fields for strings, lists you can add to and remove from.
export function FieldEditor({ value, original, onChange, label }: { value: unknown; original: unknown; onChange: (v: unknown) => void; label: string }): ReactNode {
  const changed = !same(value, original);
  if (typeof value === "string") {
    const long = value.length > 60 || String(original ?? "").length > 60 || isLongText(value);
    return (
      <label className={`field${changed ? " changed" : ""}`}>
        <span className="field-label">
          {label}
          {changed && <span className="changed-tag">edited</span>}
        </span>
        {long ? (
          <textarea value={value} rows={Math.min(16, Math.max(2, Math.ceil(value.length / 48) + value.split("\n").length - 1))} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <input value={value} onChange={(e) => onChange(e.target.value)} />
        )}
      </label>
    );
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return (
      <label className={`field${changed ? " changed" : ""}`}>
        <span className="field-label">{label}</span>
        {typeof value === "boolean" ? (
          <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        ) : (
          <input type="number" value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
        )}
      </label>
    );
  }
  if (Array.isArray(value)) {
    const orig = Array.isArray(original) ? original : [];
    return (
      <fieldset className={`field-group${changed ? " changed" : ""}`}>
        <legend>
          {label} <span className="muted">({value.length})</span>
        </legend>
        <ol className="field-items">
          {value.map((item, i) => (
            <li key={i} className="field-item">
              <FieldEditor label={`${label.replace(/s$/, "")} ${i + 1}`} value={item} original={orig[i]} onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))} />
              <button type="button" className="quiet" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove ${label.replace(/s$/, "").toLowerCase()} ${i + 1}`}>
                Remove
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="quiet" onClick={() => onChange([...value, blankLike(value[0] ?? orig[0] ?? "")])}>
          Add {label.replace(/s$/, "").toLowerCase()}
        </button>
      </fieldset>
    );
  }
  const obj = value as Record<string, unknown>;
  const origObj = (original && typeof original === "object" ? original : {}) as Record<string, unknown>;
  return (
    <div className="field-object">
      {Object.entries(obj).map(([k, v]) => (
        <FieldEditor key={k} label={humanize(k)} value={v} original={origObj[k]} onChange={(nv) => onChange({ ...obj, [k]: nv })} />
      ))}
    </div>
  );
}

export function JsonView({ value }: { value: unknown }) {
  return <pre className="code">{JSON.stringify(value, null, 2)}</pre>;
}
