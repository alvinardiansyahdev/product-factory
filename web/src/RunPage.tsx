import { useEffect, useState } from "react";
import type { RunView, StepDetail, StepNode } from "../../src/server/api-types.ts";
import { ago, api, go, post, useSnapshot } from "./api.ts";
import { JsonView, Section, StateBadge } from "./ui.tsx";

const flatten = (nodes: StepNode[]): StepNode[] => nodes.flatMap((n) => [n, ...(n.iterations ?? []).flatMap((i) => flatten(i.steps))]);

export function RunPage({ runId, selected }: { runId: string; selected: string }) {
  const { data, error } = useSnapshot<RunView>(`/api/runs/${runId}/events`);
  if (error && !data) return <p className="error page">{error}</p>;
  if (!data) return <p className="muted page">Loading…</p>;
  const all = flatten(data.steps);
  const fallback = data.run.open_gate ?? all.find((n) => n.state === "running")?.path ?? all.filter((n) => n.state !== "pending").at(-1)?.path ?? all[0]?.path;
  const node = all.find((n) => n.path === selected) ?? all.find((n) => n.path === fallback);
  const select = (path: string) => go(`/runs/${runId}/${path}`);
  return (
    <div className="run">
      <RunHeader view={data} />
      <div className="run-body">
        <nav className="steps" aria-label="Steps">
          <StepList nodes={data.steps} current={node?.path} onSelect={select} />
        </nav>
        {node && <StepPanel key={node.path} runId={runId} node={node} driven={data.run.driver_pid !== undefined} />}
      </div>
    </div>
  );
}

function RunHeader({ view }: { view: RunView }) {
  const r = view.run;
  const [error, setError] = useState<string>();
  const canResume = r.driver_pid === undefined && r.state !== "done" && r.state !== "waiting_for_gate";
  const resume = () => post(`/api/runs/${r.run_id}/resume`, {}).then(() => setError(undefined), (e: Error) => setError(e.message));
  return (
    <header className="run-header">
      <div>
        <h1>
          {r.root}/{r.flow} <span className="mono muted">{r.run_id}</span>
        </h1>
        <p>
          <StateBadge state={r.state} />{" "}
          <span className="muted">
            {r.driver_pid !== undefined ? `driven by process ${r.driver_pid}` : "no process driving this run"} · updated {ago(r.updated_at)}
          </span>
        </p>
        {r.open_gate && (
          <p className="notice">
            Waiting for your decision at <a href={`#/runs/${r.run_id}/${r.open_gate}`}>{r.open_gate}</a>.
          </p>
        )}
        {r.state === "running" && r.driver_pid === undefined && <p className="notice">This run stopped without finishing (its process ended). Resume continues from the last unfinished step.</p>}
        {r.resume_after && <p className="notice">Paused by the usage limit. Resume after {new Date(r.resume_after).toLocaleString()}.</p>}
        {r.error && <p className="error">{r.error}</p>}
        {error && <p className="error">{error}</p>}
      </div>
      {canResume && (
        <button className="primary" onClick={resume}>
          Resume
        </button>
      )}
    </header>
  );
}

function StepList({ nodes, current, onSelect }: { nodes: StepNode[]; current?: string | undefined; onSelect: (p: string) => void }) {
  return (
    <ol className="step-list">
      {nodes.map((n) => (
        <li key={n.path}>
          <button className="step" aria-current={n.path === current ? "step" : undefined} onClick={() => onSelect(n.path)} data-path={n.path}>
            <span className={`dot s-${n.state}`} aria-hidden />
            <span className="step-id">{n.id}</span>
            <span className="step-kind">{n.kind}</span>
            {n.attempts > 1 && <span className="hint">×{n.attempts}</span>}
          </button>
          {n.iterations && n.iterations.length > 0 && (
            <ol className="iterations">
              {n.iterations.map((it) => (
                <li key={it.index}>
                  <span className="muted">#{it.index}</span>
                  <StepList nodes={it.steps} current={current} onSelect={onSelect} />
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  );
}

function StepPanel({ runId, node, driven }: { runId: string; node: StepNode; driven: boolean }) {
  const [detail, setDetail] = useState<StepDetail>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    api<StepDetail>(`/api/runs/${runId}/step?path=${encodeURIComponent(node.path)}`).then(setDetail, (e: Error) => setError(e.message));
  }, [runId, node.path, node.state, node.updated_at, node.activity_bytes]);

  const rerun = () => {
    if (!confirm(`Rerun from ${node.path}? This step and everything after it starts again.`)) return;
    post(`/api/runs/${runId}/rerun`, { path: node.path }).catch((e: Error) => setError(e.message));
  };

  return (
    <section className="panel" aria-label={`Step ${node.path}`}>
      <header className="panel-header">
        <div>
          <h2 className="mono">{node.path}</h2>
          <p>
            <StateBadge state={node.state} /> <span className="muted">
              {node.kind} · {node.label}
              {node.attempts > 0 && ` · attempt ${node.attempts}`}
            </span>
          </p>
        </div>
        {!driven && node.kind !== "foreach" && node.state !== "pending" && (
          <button onClick={rerun} title="Reset this step and everything after it, then run again">
            Rerun from here
          </button>
        )}
      </header>
      {error && <p className="error">{error}</p>}
      {node.error && <p className="error">{node.error}</p>}
      {detail && <StepBody runId={runId} detail={detail} />}
    </section>
  );
}

function StepBody({ runId, detail: d }: { runId: string; detail: StepDetail }) {
  return (
    <>
      {d.gate && d.state === "awaiting_approval" && <GateEditor runId={runId} path={d.path} prompt={d.gate.prompt} show={d.gate.show} />}
      {d.attempts_activity.map((a) => (
        <Section key={a.attempt} title={`Agent activity, attempt ${a.attempt}`} open={a.attempt === d.attempts_activity.length}>
          <ol className="activity">
            {a.events.length === 0 && <li className="muted">Waiting for the agent…</li>}
            {a.events.map((e, i) => (
              <li key={i} className={`act act-${e.kind}`}>
                {e.kind === "tool" ? (
                  <>
                    <span className="act-name">{e.name}</span> <span className="mono muted">{e.input}</span>
                  </>
                ) : e.kind === "text" ? (
                  <span>{e.text}</span>
                ) : (
                  <span>
                    {e.ok ? "Finished" : `Failed: ${e.error}`}
                    {e.seconds !== undefined && ` in ${e.seconds}s`}
                    {e.cost_usd !== undefined && ` (API-equivalent cost $${e.cost_usd.toFixed(3)})`}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </Section>
      ))}
      {d.output !== undefined && (
        <Section title="Output">
          <JsonView value={d.output} />
        </Section>
      )}
      {d.gate && d.state !== "awaiting_approval" && (
        <Section title="What the gate showed" open={false}>
          <p>{d.gate.prompt}</p>
          <JsonView value={d.gate.show} />
        </Section>
      )}
      {d.rejected.map((r) => (
        <Section key={r.attempt} title={`Rejected answer, attempt ${r.attempt}`} open={false}>
          <JsonView value={r.answer} />
        </Section>
      ))}
      {d.playbook_trace !== undefined && (
        <Section title="Playbook trace" open={false}>
          <JsonView value={d.playbook_trace} />
        </Section>
      )}
      {d.toolbox_calls.length > 0 && (
        <Section title={`Toolbox calls (${d.toolbox_calls.length})`} open={false}>
          <JsonView value={d.toolbox_calls} />
        </Section>
      )}
      <Section title={`Log (${d.log.length})`} open={false}>
        <ol className="log">
          {d.log.map((e, i) => {
            const { at, event, ...rest } = e;
            return (
              <li key={i}>
                <span className="muted mono">{new Date(at).toLocaleTimeString()}</span> <b>{event}</b>{" "}
                {Object.keys(rest).length > 0 && <span className="mono muted">{JSON.stringify(rest)}</span>}
              </li>
            );
          })}
        </ol>
      </Section>
      <Section title={`Files (${d.files.length})`} open={false}>
        <ul className="files">
          {d.files.map((f) => (
            <li key={f.name}>
              <a className="mono" target="_blank" rel="noreferrer" href={`/api/runs/${runId}/file?path=${encodeURIComponent(d.path)}&name=${encodeURIComponent(f.name)}`}>
                {f.name}
              </a>{" "}
              <span className="muted">{f.bytes.toLocaleString()} B</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function GateEditor({ runId, path, prompt, show }: { runId: string; path: string; prompt: string; show: unknown }) {
  const isText = typeof show === "string";
  const original = isText ? (show as string) : JSON.stringify(show, null, 2);
  const [text, setText] = useState(original);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  let parsed: unknown = text;
  let parseError: string | undefined;
  if (!isText) {
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      parseError = (e as Error).message;
    }
  }
  const changed = text !== original;

  async function decide(approve: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      if (approve) await post(`/api/runs/${runId}/approve`, { path, ...(changed ? { edited: parsed } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      else await post(`/api/runs/${runId}/reject`, { path, note });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="gate card" aria-label="Gate">
      <h3>Your decision</h3>
      <p className="gate-prompt">{prompt}</p>
      <label>
        <span>
          {isText ? "Content (Markdown)" : "Content (JSON)"} {changed && <span className="hint">edited</span>}
        </span>
        <textarea name="gate-content" className="mono" rows={Math.min(30, original.split("\n").length + 2)} value={text} onChange={(e) => setText(e.target.value)} spellCheck={isText} />
      </label>
      {parseError && <p className="error">Not valid JSON: {parseError}</p>}
      <label>
        <span>
          Note <span className="muted">(required to reject)</span>
        </span>
        <input name="gate-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={busy || parseError !== undefined} onClick={() => decide(true)}>
          {changed ? "Approve with edits" : "Approve"}
        </button>
        <button className="danger" disabled={busy || !note.trim()} onClick={() => decide(false)}>
          Reject
        </button>
        {changed && (
          <button disabled={busy} onClick={() => setText(original)}>
            Undo edits
          </button>
        )}
      </div>
    </section>
  );
}
