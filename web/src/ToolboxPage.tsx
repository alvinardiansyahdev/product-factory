import { useCallback, useEffect, useState } from "react";
import type { ToolboxView, ToolDetail, ToolRow } from "../../src/server/api-types.ts";
import { ago, api, post } from "./api.ts";
import { Section, StateBadge } from "./ui.tsx";

export function ToolboxPage() {
  const [view, setView] = useState<ToolboxView>();
  const [selected, setSelected] = useState<ToolRow>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  const load = useCallback(() => api<ToolboxView>("/api/toolbox").then(setView, (e: Error) => setError(e.message)), []);
  useEffect(() => void load(), [load]);

  const act = (p: Promise<{ message: string }>) =>
    p.then(
      (r) => {
        setMessage(r.message);
        setError(undefined);
        void load();
      },
      (e: Error) => setError(e.message),
    );

  return (
    <div className="page">
      <h2>Toolbox</h2>
      <p className="muted">Tools agents built for themselves. A version becomes stable after 3 successful runs. Rejecting a version makes agents fall back to the previous one.</p>
      {message && <p className="notice">{message}</p>}
      {error && <p className="error">{error}</p>}
      {view && view.candidates.length > 0 && (
        <section className="card">
          <h3>Waiting for promotion to the shared shelf</h3>
          <ul>
            {view.candidates.map((c) => (
              <li key={`${c.root}:${c.tool}`}>
                <span className="mono">{c.tool}</span> <span className="muted">({c.root})</span> is also wanted by {c.wanted_by.join(", ")} for{" "}
                {c.needs.map((n) => `“${n}”`).join(", ")}{" "}
                <button onClick={() => act(post("/api/toolbox/promote", { root: c.root, ref: c.tool }))}>Promote</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!view ? (
        <p className="muted">Loading…</p>
      ) : view.tools.length === 0 ? (
        <p className="muted">No tools yet. Agents create them during runs.</p>
      ) : (
        <table className="tools">
          <thead>
            <tr>
              <th>Tool</th>
              <th>Root</th>
              <th>Status</th>
              <th>Runs ok / total</th>
              <th>Purpose</th>
            </tr>
          </thead>
          <tbody>
            {view.tools.map((t) => (
              <tr key={`${t.root}:${t.ref}`} onClick={() => setSelected(t)} aria-selected={selected?.ref === t.ref && selected.root === t.root}>
                <td className="mono">{t.ref}</td>
                <td>{t.root}</td>
                <td>
                  <StateBadge state={t.status} />
                </td>
                <td>
                  {t.successes} / {t.runs}
                </td>
                <td>{t.purpose}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {selected && <ToolPanel key={`${selected.root}:${selected.ref}`} row={selected} onAct={act} />}
    </div>
  );
}

function ToolPanel({ row, onAct }: { row: ToolRow; onAct: (p: Promise<{ message: string }>) => void }) {
  const [d, setD] = useState<ToolDetail>();
  const [note, setNote] = useState("");
  useEffect(() => {
    api<ToolDetail>(`/api/toolbox/tool?root=${encodeURIComponent(row.root)}&ref=${encodeURIComponent(row.ref)}`).then(setD);
  }, [row]);
  if (!d) return null;
  return (
    <section className="card tool-panel">
      <h3 className="mono">{d.ref}</h3>
      <p>
        <StateBadge state={d.status} /> <span className="muted">
          by {d.created_by} {ago(d.created_at)} · hash {d.hash}
          {d.based_on && ` · based on ${d.based_on}`}
        </span>
      </p>
      <p>{d.purpose}</p>
      {d.network_reason && <p className="notice">Network access: {d.network_reason}</p>}
      {d.rejected_note && <p className="error">Rejected: {d.rejected_note}</p>}
      <div className="actions">
        {d.status !== "rejected" && (
          <>
            <input placeholder="Why reject this version?" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="danger" disabled={!note.trim()} onClick={() => onAct(post("/api/toolbox/reject", { root: d.root, ref: d.ref, note }))}>
              Reject version
            </button>
          </>
        )}
        {d.owner !== "shared" && d.status !== "rejected" && <button onClick={() => onAct(post("/api/toolbox/promote", { root: d.root, ref: d.ref }))}>Promote to shared</button>}
      </div>
      <Section title="Code">
        <pre className="code">{d.code}</pre>
      </Section>
      <Section title="Tests" open={false}>
        <pre className="code">{d.tests}</pre>
      </Section>
      <Section title={`Recent runs (${d.uses.length})`} open={false}>
        <ol className="log">
          {d.uses.map((u, i) => (
            <li key={i}>
              <span className="muted">{ago(u.at)}</span> {u.agent} {u.ok ? "ok" : <span className="error-inline">failed: {u.error}</span>} <span className="muted">{u.ms} ms</span>
            </li>
          ))}
        </ol>
      </Section>
    </section>
  );
}
