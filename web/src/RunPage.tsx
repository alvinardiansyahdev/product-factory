import { useEffect, useRef, useState } from "react";
import type { Activity, RunView, StepDetail, StepNode } from "../../src/server/api-types.ts";
import { ago, api, go, post, useSnapshot } from "./api.ts";
import { FlowCanvas } from "./FlowCanvas.tsx";
import { BlueprintGate } from "./BlueprintGate.tsx";
import { GateCard } from "./GateCard.tsx";
import { TopicGate } from "./TopicGate.tsx";
import type { Shortlist } from "../../src/scoring/topic.ts";
import { DocumentView, duration, Icon, JsonView, StateBadge } from "./ui.tsx";

const flatten = (nodes: StepNode[]): StepNode[] => nodes.flatMap((n) => [n, ...(n.iterations ?? []).flatMap((i) => flatten(i.steps))]);

export function RunPage({ runId, selected }: { runId: string; selected: string }) {
  const { data, error } = useSnapshot<RunView>(`/api/runs/${runId}/events`);
  if (error && !data) return <EmptyState title="This run could not be loaded" body={error} />;
  if (!data) return <p className="loading">Loading the run…</p>;

  const all = flatten(data.steps);
  const leaves = all.filter((n) => n.kind !== "foreach");
  const fallback = data.run.open_gate ?? all.find((n) => n.state === "running")?.path ?? leaves.filter((n) => n.state !== "pending").at(-1)?.path ?? leaves[0]?.path;
  const node = all.find((n) => n.path === selected && n.kind !== "foreach") ?? all.find((n) => n.path === fallback);
  const gateNode = data.run.open_gate ? all.find((n) => n.path === data.run.open_gate) : undefined;

  return (
    <div className="run">
      <RunHeader view={data} done={leaves.filter((n) => n.state === "done").length} total={leaves.length} />
      <section className="canvas-card" aria-label="Flow">
        <FlowCanvas steps={data.steps} selected={node?.path} onSelect={(p) => go(`/runs/${runId}/${p}`)} />
      </section>
      <div className={`run-grid${gateNode ? " has-gate" : ""}`}>
        {node && <StepPanel key={node.path} runId={runId} node={node} driven={data.run.driver_pid !== undefined} />}
        <aside className="run-aside">
          {gateNode ? <OpenGate runId={runId} node={gateNode} /> : <RunInput input={data.run.input} />}
        </aside>
      </div>
    </div>
  );
}

function OpenGate({ runId, node }: { runId: string; node: StepNode }) {
  const [detail, setDetail] = useState<StepDetail>();
  useEffect(() => {
    api<StepDetail>(`/api/runs/${runId}/step?path=${encodeURIComponent(node.path)}`).then(setDetail);
  }, [runId, node.path, node.updated_at]);
  if (!detail?.gate) return <div className="gate loading">Loading the decision…</div>;
  if (detail.gate.view === "topic-shortlist") return <TopicGate key={node.updated_at} runId={runId} path={node.path} prompt={detail.gate.prompt} shortlist={detail.gate.show as Shortlist} />;
  if (detail.gate.view === "blueprint") return <BlueprintGate key={node.updated_at} runId={runId} path={node.path} prompt={detail.gate.prompt} show={detail.gate.show as never} />;
  return <GateCard key={node.updated_at} runId={runId} path={node.path} prompt={detail.gate.prompt} show={detail.gate.show} />;
}

function RunInput({ input }: { input: unknown }) {
  return (
    <section className="side-card">
      <h2>Run input</h2>
      <DocumentView value={input} />
    </section>
  );
}

function RunHeader({ view, done, total }: { view: RunView; done: number; total: number }) {
  const r = view.run;
  const [error, setError] = useState<string>();
  const stalled = r.state === "running" && r.driver_pid === undefined;
  const canResume = r.driver_pid === undefined && (r.state === "failed" || r.state === "paused" || stalled);
  const resume = () => post(`/api/runs/${r.run_id}/resume`, {}).then(() => setError(undefined), (e: Error) => setError(e.message));
  return (
    <header className="run-head">
      <a className="back" href="#/">
        <Icon name="back" /> All runs
      </a>
      <div className="run-title">
        <div>
          <h1>{r.flow}</h1>
          <p className="run-meta">
            <StateBadge state={r.state} />
            <span>
              {done} of {total} steps done
            </span>
            <span>started {ago(r.created_at)}</span>
            <span className="mono">{r.run_id}</span>
          </p>
        </div>
        {canResume && (
          <button className="primary" onClick={resume}>
            Resume run
          </button>
        )}
      </div>
      <div className="progress" aria-hidden>
        <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
      {stalled && <p className="notice">The process running this flow stopped before it finished. Resume continues from the last unfinished step.</p>}
      {r.resume_after && <p className="notice">Paused by the Claude usage limit. Resume after {new Date(r.resume_after).toLocaleString()}.</p>}
      {r.error && r.state === "failed" && <p className="error">{r.error}</p>}
      {error && <p className="error">{error}</p>}
    </header>
  );
}

type Tab = "activity" | "output" | "trace" | "log" | "files";

function StepPanel({ runId, node, driven }: { runId: string; node: StepNode; driven: boolean }) {
  const [detail, setDetail] = useState<StepDetail>();
  const [error, setError] = useState<string>();
  const [tab, setTab] = useState<Tab>();
  useEffect(() => {
    api<StepDetail>(`/api/runs/${runId}/step?path=${encodeURIComponent(node.path)}`).then(setDetail, (e: Error) => setError(e.message));
  }, [runId, node.path, node.state, node.updated_at, node.activity_bytes]);

  const tabs: { id: Tab; label: string }[] = [];
  if (detail?.attempts_activity.length) tabs.push({ id: "activity", label: "Activity" });
  if (detail && (detail.output !== undefined || detail.gate)) tabs.push({ id: "output", label: node.kind === "gate" ? "Decision" : "Output" });
  if (detail?.playbook_trace !== undefined || detail?.rejected.length || detail?.toolbox_calls.length) tabs.push({ id: "trace", label: "Checks" });
  tabs.push({ id: "log", label: "Log" }, { id: "files", label: "Files" });
  const preferred: Tab = node.state === "running" && detail?.attempts_activity.length ? "activity" : detail?.output !== undefined || detail?.gate ? "output" : tabs[0]!.id;
  const active = tab && tabs.some((t) => t.id === tab) ? tab : preferred;

  const rerun = () => {
    if (!confirm(`Run "${node.path}" and every step after it again?`)) return;
    post(`/api/runs/${runId}/rerun`, { path: node.path }).catch((e: Error) => setError(e.message));
  };
  const took = node.started_at && node.updated_at && node.state === "done" ? duration(Date.parse(node.updated_at) - Date.parse(node.started_at)) : undefined;

  return (
    <section className="panel step-panel" aria-label={`Step ${node.path}`}>
      <header className="panel-head">
        <div>
          <h2>{node.path.replaceAll("/", " › ")}</h2>
          <p className="panel-meta">
            <StateBadge state={node.state} />
            <span>{node.label}</span>
            {node.attempts > 1 && <span>attempt {node.attempts}</span>}
            {took && node.kind !== "gate" && took !== "0.0s" && <span>took {took}</span>}
          </p>
        </div>
        {!driven && (node.state === "done" || node.state === "failed") && (
          <button className="quiet" onClick={rerun}>
            Run again from here
          </button>
        )}
      </header>
      {error && <p className="error">{error}</p>}
      {node.error && <p className="error">{node.error}</p>}
      {!detail ? (
        <p className="loading">Loading…</p>
      ) : node.state === "pending" ? (
        <EmptyState title="Not started yet" body="This step runs after the steps before it finish." />
      ) : (
        <>
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={t.id === active} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="tab-body" role="tabpanel">
            {active === "activity" && <ActivityFeed attempts={detail.attempts_activity} live={node.state === "running"} />}
            {active === "output" &&
              (detail.state === "awaiting_approval" ? (
                <EmptyState title="Waiting for you" body="Review this content and decide in the “Needs your decision” card." />
              ) : (
                <OutputView detail={detail} />
              ))}
            {active === "trace" && <Checks detail={detail} />}
            {active === "log" && <Log detail={detail} />}
            {active === "files" && <Files runId={runId} detail={detail} />}
          </div>
        </>
      )}
    </section>
  );
}

const base = (p: unknown) => String(p ?? "").split("/").pop();

function describe(e: Extract<Activity, { kind: "tool" }>): { title: string; detail: string } {
  let input: Record<string, unknown> = {};
  try {
    input = JSON.parse(e.input) as Record<string, unknown>;
  } catch {
    // clipped input; show the raw text
  }
  if (e.name === "Read") return { title: "Read a file", detail: base(input.file_path) ?? "" };
  if (e.name === "StructuredOutput") return { title: "Submitted the answer", detail: "" };
  if (e.name === "WebSearch") return { title: "Searched the web", detail: String(input.query ?? "") };
  if (e.name === "WebFetch") return { title: "Opened a page", detail: String(input.url ?? "") };
  const tb = /^mcp__toolbox__toolbox_(\w+)$/.exec(e.name);
  if (tb) {
    const verb = { search: "Searched the toolbox", describe: "Looked at a tool", run: "Ran a tool", propose: "Proposed a new tool" }[tb[1]!] ?? `Toolbox ${tb[1]}`;
    return { title: verb, detail: String(input.need ?? input.tool ?? "") };
  }
  return { title: e.name, detail: e.input };
}

function ActivityFeed({ attempts, live }: { attempts: StepDetail["attempts_activity"]; live: boolean }) {
  const end = useRef<HTMLLIElement>(null);
  const count = attempts.reduce((n, a) => n + a.events.length, 0);
  useEffect(() => {
    if (live) end.current?.scrollIntoView({ block: "nearest" });
  }, [count, live]);
  return (
    <div className="feed">
      {attempts.map((a) => (
        <div key={a.attempt}>
          {attempts.length > 1 && <h3 className="feed-attempt">Attempt {a.attempt}</h3>}
          <ol className="timeline">
            {a.events.map((e, i) => {
              if (e.kind === "tool") {
                const d = describe(e);
                return (
                  <li key={i} className="ev ev-tool">
                    <Icon name="tool" />
                    <div>
                      <b>{d.title}</b>
                      {d.detail && <span className="ev-detail">{d.detail}</span>}
                    </div>
                  </li>
                );
              }
              if (e.kind === "text")
                return (
                  <li key={i} className="ev ev-say">
                    <Icon name="say" />
                    <p>{e.text}</p>
                  </li>
                );
              return (
                <li key={i} className={`ev ev-end${e.ok ? "" : " ev-bad"}`}>
                  <Icon name={e.ok ? "finish" : "failed"} />
                  <div>
                    <b>{e.ok ? "Finished" : "Stopped with an error"}</b>
                    <span className="ev-detail">
                      {e.seconds !== undefined && `${e.seconds}s`}
                      {e.error}
                    </span>
                  </div>
                </li>
              );
            })}
            {live && a.attempt === attempts.length && (
              <li className="ev ev-live" ref={end}>
                <Icon name="running" />
                <span>Working…</span>
              </li>
            )}
          </ol>
        </div>
      ))}
    </div>
  );
}

function OutputView({ detail: d }: { detail: StepDetail }) {
  const [json, setJson] = useState(false);
  const value = d.gate && d.output === undefined ? d.gate.show : d.output;
  const decision = d.gate && d.output && typeof d.output === "object" ? (d.output as { approved: unknown; edited: boolean; note: string | null }) : undefined;
  return (
    <div className="output">
      <div className="output-bar">
        {decision && <span className="muted">{decision.edited ? "Approved with your edits" : "Approved as shown"}{decision.note ? ` · note: ${decision.note}` : ""}</span>}
        <button className="link" onClick={() => setJson(!json)}>
          {json ? "Show as document" : "Show JSON"}
        </button>
      </div>
      {json ? <JsonView value={value} /> : <DocumentView value={decision ? decision.approved : value} />}
    </div>
  );
}

function Checks({ detail: d }: { detail: StepDetail }) {
  const trace = Array.isArray(d.playbook_trace) ? (d.playbook_trace as { step: string; status: string; reason?: string }[]) : [];
  return (
    <div className="checks">
      {trace.length > 0 && (
        <>
          <h3>Playbook steps</h3>
          <ol className="trace">
            {trace.map((t, i) => (
              <li key={i} className={`trace-${t.status}`}>
                <Icon name={t.status === "done" ? "done" : "pending"} />
                <div>
                  <b>{t.step}</b> <span className="muted">{t.status}</span>
                  {t.reason && <p>{t.reason}</p>}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      {d.rejected.map((r) => (
        <details key={r.attempt} className="rejected">
          <summary>Answer rejected on attempt {r.attempt}</summary>
          <JsonView value={r.answer} />
        </details>
      ))}
      {d.toolbox_calls.length > 0 && (
        <>
          <h3>Toolbox calls</h3>
          <JsonView value={d.toolbox_calls} />
        </>
      )}
    </div>
  );
}

function Log({ detail: d }: { detail: StepDetail }) {
  if (d.log.length === 0) return <p className="muted">Nothing logged yet.</p>;
  return (
    <ol className="log">
      {d.log.map((e, i) => {
        const { at, event, ...rest } = e;
        return (
          <li key={i}>
            <time className="mono">{new Date(at).toLocaleTimeString()}</time>
            <b>{event.replace(/_/g, " ")}</b>
            {Object.keys(rest).length > 0 && <span className="mono muted">{JSON.stringify(rest)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Files({ runId, detail: d }: { runId: string; detail: StepDetail }) {
  if (d.files.length === 0) return <p className="muted">No files yet.</p>;
  return (
    <ul className="files">
      {d.files.map((f) => (
        <li key={f.name}>
          <a className="mono" target="_blank" rel="noreferrer" href={`/api/runs/${runId}/file?path=${encodeURIComponent(d.path)}&name=${encodeURIComponent(f.name)}`}>
            {f.name}
          </a>
          <span className="muted">{f.bytes.toLocaleString()} bytes</span>
        </li>
      ))}
    </ul>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  );
}
