import { useCallback, useEffect, useState } from "react";
import type { ToolboxView, ToolDetail, ToolRow } from "../../src/server/api-types.ts";
import { ago, api, post } from "./api.ts";
import { EmptyState } from "./RunPage.tsx";
import { StateBadge } from "./ui.tsx";

export function ToolboxPage() {
  const [view, setView] = useState<ToolboxView>();
  const [picked, setSelected] = useState<ToolRow>();
  const selected = picked ?? view?.tools[0];
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  const load = useCallback(() => api<ToolboxView>("/api/toolbox").then(setView, (e: Error) => setError(e.message)), []);
  useEffect(() => void load(), [load]);

  // One action at a time: buttons stay disabled until the server answers.
  const [busy, setBusy] = useState(false);
  const act = (p: Promise<{ message: string }>) => {
    setBusy(true);
    return p
      .then(
        (r) => {
          setMessage(r.message);
          setError(undefined);
          void load();
        },
        (e: Error) => setError(e.message),
      )
      .finally(() => setBusy(false));
  };

  return (
    <div className="toolbox">
      <header className="toolbox-head">
        <h1>Toolbox</h1>
        <p className="muted">Tools the agents wrote for themselves. A version becomes stable after 3 successful runs. If you reject a version, agents fall back to the one before it.</p>
      </header>
      {message && <p className="notice">{message}</p>}
      {error && <p className="error">{error}</p>}
      {view && view.candidates.length > 0 && (
        <section className="waiting">
          <h2>Wanted by more than one agent</h2>
          <ul>
            {view.candidates.map((c) => (
              <li key={`${c.root}:${c.tool}`} className="candidate">
                <span>
                  <b className="mono">{c.tool}</b> is also wanted by {c.wanted_by.join(", ")} for {c.needs.map((n) => `“${n}”`).join(", ")}
                </span>
                <button disabled={busy} onClick={() => act(post("/api/toolbox/promote", { root: c.root, ref: c.tool }))}>Share with all agents</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!view ? (
        <p className="loading">Loading tools…</p>
      ) : view.tools.length === 0 ? (
        <EmptyState title="No tools yet" body="Agents write tools during runs when a job needs counting, parsing, or converting." />
      ) : (
        <div className="toolbox-grid">
          <ul className="tool-list" aria-label="Tools">
            {view.tools.map((t) => (
              <li key={`${t.root}:${t.ref}`}>
                <button className="tool-row" aria-current={selected?.ref === t.ref && selected.root === t.root ? "true" : undefined} onClick={() => setSelected(t)}>
                  <span className="tool-row-top">
                    <b className="mono">
                      {t.name}@v{t.version}
                    </b>
                    <StateBadge state={t.status} />
                  </span>
                  <span className="muted small">
                    {t.owner} · {t.root} · {t.successes} of {t.runs} runs ok
                  </span>
                  <span className="small">{t.purpose}</span>
                </button>
              </li>
            ))}
          </ul>
          {selected && <ToolPanel key={`${selected.root}:${selected.ref}`} row={selected} onAct={act} busy={busy} />}
        </div>
      )}
    </div>
  );
}

function ToolPanel({ row, onAct, busy }: { row: ToolRow; onAct: (p: Promise<{ message: string }>) => void; busy: boolean }) {
  const [d, setD] = useState<ToolDetail>();
  const [error, setError] = useState<string>();
  const [note, setNote] = useState("");
  useEffect(() => {
    api<ToolDetail>(`/api/toolbox/tool?root=${encodeURIComponent(row.root)}&ref=${encodeURIComponent(row.ref)}`).then(setD, (e: Error) => setError(e.message));
  }, [row]);
  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="loading">Loading…</p>;
  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h2 className="mono">{d.ref}</h2>
          <p className="panel-meta">
            <StateBadge state={d.status} />
            <span>
              by {d.created_by} {ago(d.created_at)}
            </span>
            {d.based_on && <span>based on {d.based_on}</span>}
          </p>
        </div>
      </header>
      <p>{d.purpose}</p>
      {d.network_reason && <p className="notice">Allowed to use the internet: {d.network_reason}</p>}
      {d.rejected_note && <p className="error">Rejected: {d.rejected_note}</p>}
      {d.status !== "rejected" && (
        <div className="tool-actions">
          <label className="field grow">
            <span className="field-label">Reject this version</span>
            <input placeholder="What is wrong with it?" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className="danger-solid" disabled={busy || !note.trim()} onClick={() => onAct(post("/api/toolbox/reject", { root: d.root, ref: d.ref, note }))}>
            Reject
          </button>
          {d.owner !== "shared" && <button disabled={busy} onClick={() => onAct(post("/api/toolbox/promote", { root: d.root, ref: d.ref }))}>Share with all agents</button>}
        </div>
      )}
      <details open>
        <summary>Code</summary>
        <pre className="code">{d.code}</pre>
      </details>
      <details>
        <summary>Tests</summary>
        <pre className="code">{d.tests}</pre>
      </details>
      <details>
        <summary>Recent runs ({d.uses.length})</summary>
        <ol className="log">
          {d.uses.map((u, i) => (
            <li key={i}>
              <time>{ago(u.at)}</time>
              <b>{u.agent}</b>
              {u.ok ? <span>ok in {u.ms} ms</span> : <span className="danger-text">failed: {u.error}</span>}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
