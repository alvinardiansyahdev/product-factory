import { useCallback, useEffect, useState } from "react";
import type { AgentEvals, CaseView, LabelRow } from "../../src/server/api-types.ts";
import { ago, api, post } from "./api.ts";
import { EmptyState } from "./RunPage.tsx";
import { Icon } from "./ui.tsx";

type Picked = { agent: string; caseId: string };

const json = (v: unknown) => JSON.stringify(v, null, 2) ?? "undefined";

// Eval outcome, in eval words rather than run states.
function Result({ pass }: { pass: boolean | undefined }) {
  if (pass === undefined) return <span className="badge">not run</span>;
  return (
    <span className={`badge ${pass ? "s-done" : "s-failed"}`}>
      <Icon name={pass ? "done" : "failed"} />
      {pass ? "passed" : "failed"}
    </span>
  );
}

// "motive" from "pain_points[*].motive": the field the owner is asked about.
const fieldName = (path: string) => (path.split(".").pop() ?? path).replace(/\[.*\]/, "").replace(/_/g, " ");
const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

export function EvalsPage({ only }: { only?: string }) {
  const [all, setView] = useState<AgentEvals[]>();
  const view = only ? all?.filter((a) => a.agent === only) : all;
  const [picked, setPicked] = useState<Picked>();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const load = useCallback(() => api<AgentEvals[]>("/api/evals").then(setView, (e: Error) => setError(e.message)), []);
  useEffect(() => void load(), [load]);

  const first = view?.find((a) => a.cases.length);
  const sel = picked ?? (first ? { agent: first.agent, caseId: first.cases[0]!.id } : undefined);
  const agent = view?.find((a) => a.agent === sel?.agent);
  const kase = agent?.cases.find((c) => c.id === sel?.caseId);

  const save = (row: LabelRow, value: unknown, why: string) =>
    post<{ ok: true }>("/api/evals/label", { agent: agent!.agent, case_id: kase!.id, index: row.index, value, why }).then(
      () => {
        setMessage(`Saved: ${fieldName(row.path)} = ${show(value)}.`);
        setError(undefined);
        void load();
      },
      (e: Error) => setError(e.message),
    );

  return (
    <div className="toolbox">
      <header className="toolbox-head">
        <h1>Evals</h1>
        <p className="muted">
          What each agent is expected to answer, next to what it answered in its latest eval run. Correct an expectation when it is wrong, or confirm it; your labels are saved to the
          agent's cases and marked as yours. Run <code>pf eval &lt;agent&gt;</code> to refresh.
        </p>
      </header>
      {message && <p className="notice">{message}</p>}
      {error && <p className="error">{error}</p>}
      {!view ? (
        <p className="loading">Loading evals…</p>
      ) : view.length === 0 ? (
        <EmptyState title="No eval cases yet" body="Eval cases live in evals/<agent>/cases.jsonl." />
      ) : (
        <div className="toolbox-grid">
          <nav className="eval-nav" aria-label="Eval cases">
            {view.map((a) => (
              <section key={a.agent}>
                <h2 className="eval-agent">
                  <span className="mono">{a.agent}</span>
                  <span className="muted small">{a.latest ? `${Math.round(a.latest.pass_rate * 100)}% · ${ago(a.latest.started_at)}` : "not run yet"}</span>
                </h2>
                <ul className="tool-list">
                  {a.cases.map((c) => (
                    <li key={c.id}>
                      <button className="tool-row" aria-current={sel?.agent === a.agent && sel.caseId === c.id ? "true" : undefined} onClick={() => setPicked({ agent: a.agent, caseId: c.id })}>
                        <span className="tool-row-top">
                          <b className="mono small">{c.id}</b>
                          <Result pass={c.last_pass} />
                        </span>
                        <span className="muted small">
                          {c.expectations.length} expectations · {c.expectations.filter((e) => e.labelled_by).length} labelled by you
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>
          {agent && kase && <CasePanel key={`${agent.agent}:${kase.id}`} agent={agent} kase={kase} onSave={save} />}
        </div>
      )}
    </div>
  );
}

function CasePanel({ agent, kase, onSave }: { agent: AgentEvals; kase: CaseView; onSave: (row: LabelRow, value: unknown, why: string) => Promise<void> }) {
  const open = kase.expectations.filter((e) => e.op !== "check" && !e.labelled_by);
  const confirmAll = async () => {
    for (const row of open) await onSave(row, row.value, row.why);
  };
  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h2 className="mono">{kase.id}</h2>
          <p className="panel-meta">
            <span>{agent.agent}</span>
            {agent.latest && <span>{agent.latest.model}</span>}
            <span>inputs: {kase.inputs.join(", ")}</span>
          </p>
        </div>
      </header>
      {kase.brief ? (
        <blockquote className="case-brief">
          {kase.brief.split("\n").map((line, i) => (
            <p key={i} className={i ? "muted" : undefined}>
              {line}
            </p>
          ))}
        </blockquote>
      ) : (
        <p>{kase.task}</p>
      )}
      <div className="tool-actions">
        <span className="muted small">
          {kase.expectations.length - open.length} of {kase.expectations.length} labelled by you
        </span>
        {open.length > 0 && <button onClick={() => void confirmAll()}>Confirm all suggestions</button>}
      </div>
      <ol className="expect-list">
        {kase.expectations.map((row, i) => (
          <Expectation key={row.index} row={row} onSave={onSave} showWhy={i === 0 || row.why !== kase.expectations[i - 1]!.why} />
        ))}
      </ol>
    </section>
  );
}

function Expectation({ row, onSave, showWhy }: { row: LabelRow; onSave: (row: LabelRow, value: unknown, why: string) => Promise<void>; showWhy: boolean }) {
  const [text, setText] = useState(json(row.value));
  const [why, setWhy] = useState(row.why);
  const [bad, setBad] = useState<string>();
  const editable = row.op !== "check";
  const submit = (value: unknown, reason = why) => void onSave(row, value, reason);
  const parsed = () => {
    try {
      return { ok: true as const, value: JSON.parse(text) as unknown };
    } catch {
      return { ok: false as const };
    }
  };
  if (row.choices) {
    const picked = (c: unknown) => JSON.stringify(c) === JSON.stringify(row.value);
    return (
      <li className="expect">
        <div className="expect-head">
          <b>{fieldName(row.path)}</b>
          {row.failures !== undefined && <Result pass={row.failures.length === 0} />}
          {row.labelled_by ? <span className="badge s-stable">your label</span> : <span className="badge">suggested</span>}
        </div>
        <div className="chips" role="radiogroup" aria-label={fieldName(row.path)}>
          {row.choices.map((c) => (
            <button
              key={show(c)}
              className="chip choice"
              role="radio"
              aria-checked={picked(c)}
              onClick={() => submit(c, picked(c) ? why : "owner's label")}
            >
              {show(c)}
            </button>
          ))}
        </div>
        {showWhy && <p className="muted small">{row.why}</p>}
        {row.observed && <p className="small">Agent answered: {row.observed.map(show).join(", ") || "nothing"}</p>}
      </li>
    );
  }
  // "At most 0 items": the owner only confirms that nothing should come out.
  if (row.op === "max_items" && row.value === 0) {
    return (
      <li className="expect">
        <div className="expect-head">
          <b>expected: no {fieldName(row.path)}</b>
          {row.failures !== undefined && <Result pass={row.failures.length === 0} />}
          {row.labelled_by ? <span className="badge s-stable">your label</span> : <span className="badge">suggested</span>}
        </div>
        <p className="muted small">{row.why}</p>
        {!row.labelled_by && (
          <div className="tool-actions">
            <button onClick={() => submit(0)}>Confirm</button>
          </div>
        )}
      </li>
    );
  }
  return (
    <li className="expect">
      <div className="expect-head">
        <code className="mono">{row.path}</code>
        <span className="muted small">{row.op.replace(/_/g, " ")}</span>
        <Result pass={row.failures === undefined ? undefined : row.op === "equals" && row.observed?.length === 1 ? json(row.observed[0]) === json(row.value) : row.failures.length === 0} />
        {row.labelled_by && <span className="badge s-stable">your label</span>}
      </div>
      <p className="muted small">{row.why}</p>
      {editable ? (
        <div className="expect-values">
          <label className="field">
            <span className="field-label">Expected</span>
            <textarea className="mono" rows={Math.min(8, text.split("\n").length)} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="field">
            <span className="field-label">Observed in the last run</span>
            <pre className="code">{row.observed ? row.observed.map(json).join("\n") : "not run yet"}</pre>
          </div>
        </div>
      ) : (
        row.failures && row.failures.length > 0 && <pre className="code">{row.failures.join("\n")}</pre>
      )}
      {editable && (
        <div className="tool-actions">
          <label className="field grow">
            <span className="field-label">Why this is the right answer</span>
            <input value={why} onChange={(e) => setWhy(e.target.value)} />
          </label>
          <button
            onClick={() => {
              const p = parsed();
              if (!p.ok) return setBad("Expected must be valid JSON, for example \"T2\" or [\"T1\", \"T2\"].");
              setBad(undefined);
              submit(p.value);
            }}
          >
            Save label
          </button>
          {row.observed?.length === 1 && row.op === "equals" && json(row.observed[0]) !== json(row.value) && (
            <button className="quiet" onClick={() => submit(row.observed![0], why === row.why ? "owner confirmed the agent's answer" : why)}>
              Use observed
            </button>
          )}
        </div>
      )}
      {bad && <p className="field-error">{bad}</p>}
    </li>
  );
}
