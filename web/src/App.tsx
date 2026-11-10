import { useEffect, useState } from "react";
import type { FlowEntry, RunSummary } from "../../src/server/api-types.ts";
import { ago, api, go, post, useHash, useSnapshot } from "./api.ts";
import { EmptyState, RunPage } from "./RunPage.tsx";
import { ToolboxPage } from "./ToolboxPage.tsx";
import { Icon, StateBadge } from "./ui.tsx";

type Theme = "light" | "dark";

function useTheme(): [Theme, () => void] {
  const initial = (): Theme => {
    try {
      const saved = localStorage.getItem("pf-theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // storage blocked; follow the system
    }
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  };
  const [theme, setTheme] = useState<Theme>(initial);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggle = () =>
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("pf-theme", next);
      } catch {
        // not persisted; still switches for this visit
      }
      return next;
    });
  return [theme, toggle];
}

export function App() {
  const hash = useHash();
  const [theme, toggleTheme] = useTheme();
  const runs = useSnapshot<RunSummary[]>("/api/events");
  const waiting = (runs.data ?? []).filter((r) => r.open_gate);
  const run = /^\/runs\/([^/]+)\/?(.*)$/.exec(hash);
  const section = hash.startsWith("/toolbox") ? "toolbox" : "runs";
  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          Product Factory
        </a>
        <nav aria-label="Main">
          <a href="#/" aria-current={section === "runs" ? "page" : undefined}>
            Runs
          </a>
          <a href="#/toolbox" aria-current={section === "toolbox" ? "page" : undefined}>
            Toolbox
          </a>
        </nav>
        <div className="topbar-end">
          {waiting.length > 0 && (
            <a className="needs-you" href={`#/runs/${waiting[0]!.run_id}/${waiting[0]!.open_gate}`}>
              <Icon name="gate" />
              {waiting.length} {waiting.length === 1 ? "decision" : "decisions"} waiting
            </a>
          )}
          <button className="icon-button" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
        </div>
      </header>
      <main>
        {run ? (
          <RunPage key={run[1]} runId={run[1]!} selected={decodeURIComponent(run[2] ?? "")} />
        ) : section === "toolbox" ? (
          <ToolboxPage />
        ) : (
          <RunsPage runs={runs.data} error={runs.error} />
        )}
      </main>
    </div>
  );
}

function RunsPage({ runs, error }: { runs?: RunSummary[] | undefined; error?: string | undefined }) {
  const waiting = (runs ?? []).filter((r) => r.open_gate);
  const others = (runs ?? []).filter((r) => !r.open_gate);
  return (
    <div className="home">
      <div className="home-main">
        <h1>Runs</h1>
        {error && !runs && <p className="error">Lost the connection to the server: {error}</p>}
        {waiting.length > 0 && (
          <section className="waiting" aria-labelledby="waiting-title">
            <h2 id="waiting-title">Waiting for your decision</h2>
            <ul>
              {waiting.map((r) => (
                <li key={r.run_id}>
                  <a className="waiting-item" href={`#/runs/${r.run_id}/${r.open_gate}`}>
                    <span className="gate-mark small">
                      <Icon name="gate" />
                    </span>
                    <span>
                      <b>
                        {r.flow} › {r.open_gate}
                      </b>
                      <span className="muted">
                        {" "}
                        · waiting since {ago(r.updated_at)} · <span className="mono">{r.run_id}</span>
                      </span>
                    </span>
                    <span className="waiting-cta">Review</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!runs ? (
          <p className="loading">Loading runs…</p>
        ) : runs.length === 0 ? (
          <EmptyState title="No runs yet" body="Start a flow with the form on this page. Its steps appear here while it works." />
        ) : (
          others.length > 0 && (
            <section aria-labelledby="all-title">
              <h2 id="all-title">{waiting.length > 0 ? "Other runs" : "All runs"}</h2>
              <ul className="run-rows">
                {others.map((r) => (
                  <li key={r.run_id}>
                    <a className="run-row" href={`#/runs/${r.run_id}`} data-run={r.run_id}>
                      <span className="run-row-flow">{r.flow}</span>
                      <StateBadge state={r.state} />
                      <span className="muted">{r.driver_pid !== undefined ? "working now" : `updated ${ago(r.updated_at)}`}</span>
                      <span className="mono muted run-row-id">{r.run_id}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )
        )}
      </div>
      <StartRun />
    </div>
  );
}

function StartRun() {
  const [flows, setFlows] = useState<FlowEntry[]>();
  const [flow, setFlow] = useState("");
  const [input, setInput] = useState("{}");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<FlowEntry[]>("/api/flows").then(
      (f) => {
        setFlows(f);
        if (f[0]) pick(f[0]);
      },
      (e: Error) => setError(e.message),
    );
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
      setError(`The input is not valid JSON: ${(e as Error).message}`);
      return;
    }
    setBusy(true);
    try {
      const { run_id } = await post<{ run_id: string }>("/api/runs", { flow, input: parsed });
      go(`/runs/${run_id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const current = flows?.find((f) => f.id === flow);
  return (
    <aside className="side-card start">
      <h2>Start a flow</h2>
      {!flows ? (
        <p className="loading">Loading flows…</p>
      ) : flows.length === 0 ? (
        <p className="muted">No flows exist yet.</p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">Flow</span>
            <select value={flow} onChange={(e) => pick(flows.find((f) => f.id === e.target.value)!)} name="flow">
              {flows.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.id}
                </option>
              ))}
            </select>
          </label>
          {current && <p className="muted small">{current.description}</p>}
          <label className="field">
            <span className="field-label">Input (JSON)</span>
            <textarea name="input" value={input} onChange={(e) => setInput(e.target.value)} rows={8} spellCheck={false} className="mono" />
          </label>
          <button className="primary" onClick={start} disabled={busy || !flow}>
            {busy ? "Starting…" : `Start ${current?.name ?? "flow"}`}
          </button>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </aside>
  );
}
