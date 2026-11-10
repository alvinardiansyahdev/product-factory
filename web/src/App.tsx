import { useEffect, useState } from "react";
import type { FlowEntry, RunSummary } from "../../src/server/api-types.ts";
import { ago, api, go, post, useHash, useSnapshot } from "./api.ts";
import { RunPage } from "./RunPage.tsx";
import { ToolboxPage } from "./ToolboxPage.tsx";
import { StateBadge } from "./ui.tsx";

export function App() {
  const hash = useHash();
  const run = /^\/runs\/([^/]+)\/?(.*)$/.exec(hash);
  const section = hash.startsWith("/toolbox") ? "toolbox" : "runs";
  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          Product Factory
        </a>
        <nav>
          <a href="#/" aria-current={section === "runs" ? "page" : undefined}>
            Runs
          </a>
          <a href="#/toolbox" aria-current={section === "toolbox" ? "page" : undefined}>
            Toolbox
          </a>
        </nav>
      </header>
      <main>{run ? <RunPage key={run[1]} runId={run[1]!} selected={decodeURIComponent(run[2] ?? "")} /> : section === "toolbox" ? <ToolboxPage /> : <RunsPage />}</main>
    </div>
  );
}

function RunsPage() {
  const runs = useSnapshot<RunSummary[]>("/api/events");
  return (
    <div className="page">
      <StartRun />
      <section>
        <h2>Runs</h2>
        {runs.error && <p className="error">{runs.error}</p>}
        {!runs.data ? (
          <p className="muted">Loading…</p>
        ) : runs.data.length === 0 ? (
          <p className="muted">No runs yet. Start one above.</p>
        ) : (
          <table className="runs">
            <thead>
              <tr>
                <th>Run</th>
                <th>Flow</th>
                <th>State</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {runs.data.map((r) => (
                <tr key={r.run_id} onClick={() => go(`/runs/${r.run_id}`)} data-run={r.run_id}>
                  <td>
                    <a href={`#/runs/${r.run_id}`} className="mono">
                      {r.run_id}
                    </a>
                  </td>
                  <td>
                    {r.root}/{r.flow}
                  </td>
                  <td>
                    <StateBadge state={r.state} />
                    {r.open_gate && <span className="hint"> gate: {r.open_gate}</span>}
                    {r.driver_pid !== undefined && <span className="hint"> driving</span>}
                  </td>
                  <td className="muted">{ago(r.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function StartRun() {
  const [flows, setFlows] = useState<FlowEntry[]>([]);
  const [flow, setFlow] = useState("");
  const [input, setInput] = useState("{}");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<FlowEntry[]>("/api/flows")
      .then((f) => {
        setFlows(f);
        if (f[0]) pick(f[0]);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  function pick(f: FlowEntry) {
    setFlow(f.id);
    setInput(JSON.stringify(f.example_input, null, 2));
  }

  async function start() {
    setError(undefined);
    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch (e) {
      setError(`Input is not valid JSON: ${(e as Error).message}`);
      return;
    }
    setBusy(true);
    try {
      const { run_id } = await post<{ run_id: string }>("/api/runs", { flow, input: parsed });
      go(`/runs/${run_id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const current = flows.find((f) => f.id === flow);
  return (
    <section className="card">
      <h2>Start a run</h2>
      <label>
        Flow
        <select value={flow} onChange={(e) => pick(flows.find((f) => f.id === e.target.value)!)} name="flow">
          {flows.map((f) => (
            <option key={f.id} value={f.id}>
              {f.id}
            </option>
          ))}
        </select>
      </label>
      {current && <p className="muted">{current.description}</p>}
      <label>
        Input (JSON)
        <textarea name="input" value={input} onChange={(e) => setInput(e.target.value)} rows={6} spellCheck={false} className="mono" />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary" onClick={start} disabled={busy || !flow}>
        {busy ? "Starting…" : "Start run"}
      </button>
    </section>
  );
}
