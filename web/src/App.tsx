import { useEffect, useState } from "react";
import type { FlowEntry, RunSummary } from "../../src/server/api-types.ts";
import { ago, api, go, post, useHash, useSnapshot } from "./api.ts";
import { EmptyState, RunPage } from "./RunPage.tsx";
import { ToolboxPage } from "./ToolboxPage.tsx";
import { EvalsPage } from "./EvalsPage.tsx";
import { Icon, StateBadge } from "./ui.tsx";

type Theme = "light" | "dark";

// Dark is the default, as in the owner's reference (DESIGN.md); the choice is remembered.
function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem("pf-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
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
  const section = hash.startsWith("/toolbox") ? "toolbox" : hash.startsWith("/evals") ? "evals" : hash.startsWith("/new") ? "new" : "runs";
  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#/">
          Product Factory
        </a>
        <nav aria-label="Main" className="side-nav">
          <a href="#/new" aria-current={section === "new" ? "page" : undefined}>
            <Icon name="plus" /> New run
          </a>
          <a href="#/" aria-current={section === "runs" ? "page" : undefined}>
            <Icon name="runs" /> Runs
          </a>
          <a href="#/toolbox" aria-current={section === "toolbox" ? "page" : undefined}>
            <Icon name="tool" /> Toolbox
          </a>
          <a href="#/evals" aria-current={section === "evals" ? "page" : undefined}>
            <Icon name="evals" /> Evals
          </a>
        </nav>
        <div className="side-end">
          {waiting.length > 0 && (
            <a className="needs-you" href={`#/runs/${waiting[0]!.run_id}/${waiting[0]!.open_gate}`}>
              <Icon name="gate" />
              <span>
                {waiting.length} {waiting.length === 1 ? "decision" : "decisions"} waiting
              </span>
            </a>
          )}
          <button className="side-button" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
            <Icon name={theme === "dark" ? "sun" : "moon"} /> {theme === "dark" ? "Light theme" : "Dark theme"}
          </button>
        </div>
      </aside>
      <main className="main">
        {run ? (
          <RunPage key={run[1]} runId={run[1]!} selected={decodeURIComponent(run[2] ?? "")} />
        ) : section === "toolbox" ? (
          <ToolboxPage />
        ) : section === "evals" ? (
          <EvalsPage only={/^\/evals\/([a-z0-9-]+)/.exec(hash)?.[1]} />
        ) : section === "new" ? (
          <StartRun />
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
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Runs</h1>
          <p className="muted">Every flow you started, newest first.</p>
        </div>
        <a className="button primary" href="#/new">
          <Icon name="plus" /> New run
        </a>
      </header>
      {error && !runs && <p className="error">Lost the connection to the server: {error}</p>}
      {waiting.length > 0 && (
        <section className="waiting" aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="gradient-text">
            Waiting for your decision
          </h2>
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
        <EmptyState title="No runs yet" body="Start a flow from New run. Its steps appear here while it works." />
      ) : (
        others.length > 0 && (
          <section className="list-card" aria-labelledby="all-title">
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
    <div className="page narrow">
      <header className="page-head center">
        <div>
          <h1>
            Start a new <span className="gradient-text">run</span>
          </h1>
          <p className="muted">Pick a flow and give it its input. You can watch every step and decide at each gate.</p>
        </div>
      </header>
      <section className="list-card start">
        {!flows ? (
          <p className="loading">Loading flows…</p>
        ) : flows.length === 0 ? (
          <p className="muted">No flows exist yet.</p>
        ) : (
          <>
            <div className="flow-picks" role="radiogroup" aria-label="Flow">
              {flows.map((f) => (
                <button key={f.id} role="radio" aria-checked={f.id === flow} className="flow-pick" onClick={() => pick(f)} data-flow={f.id}>
                  <b>{f.name}</b>
                  <span className="muted small">{f.description}</span>
                  <span className="mono muted small">{f.root}</span>
                </button>
              ))}
            </div>
            <label className="field">
              <span className="field-label">Input (JSON)</span>
              <textarea name="input" value={input} onChange={(e) => setInput(e.target.value)} rows={8} spellCheck={false} className="mono" />
            </label>
            <button className="primary start-button" onClick={start} disabled={busy || !flow}>
              <Icon name="plus" />
              {busy ? "Starting…" : `Start ${current?.name ?? "flow"}`}
            </button>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  );
}
