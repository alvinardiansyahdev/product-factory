import type { ReactNode } from "react";

export function StateBadge({ state }: { state: string }) {
  return (
    <span className={`badge s-${state}`} data-state={state}>
      {state.replace(/_/g, " ")}
    </span>
  );
}

export function JsonView({ value, depth = 0 }: { value: unknown; depth?: number }): ReactNode {
  if (value === null || typeof value !== "object") {
    if (typeof value === "string") return <span className="j-str">{value}</span>;
    return <span className="j-lit">{String(value)}</span>;
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value);
  if (entries.length === 0) return <span className="j-lit">{Array.isArray(value) ? "[]" : "{}"}</span>;
  return (
    <ul className="json">
      {entries.map(([k, v]) => {
        const nested = v !== null && typeof v === "object" && Object.keys(v).length > 0;
        return (
          <li key={k}>
            {nested ? (
              <details open={depth < 2}>
                <summary>
                  <span className="j-key">{k}</span> <span className="muted">{Array.isArray(v) ? `[${(v as unknown[]).length}]` : "{…}"}</span>
                </summary>
                <JsonView value={v} depth={depth + 1} />
              </details>
            ) : (
              <>
                <span className="j-key">{k}</span> <JsonView value={v} depth={depth + 1} />
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Section({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="section" open={open}>
      <summary>{title}</summary>
      <div className="section-body">{children}</div>
    </details>
  );
}
