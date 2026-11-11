import { useMemo, useState } from "react";
import { DEFAULT_WEIGHTS, rankTopics, type Dimension, type ScoredTopic, type Shortlist, type TopicDecision, type Weights } from "../../src/scoring/topic.ts";
import { parseTrendsCsv, summarizeTimeline } from "../../src/sources/trends.ts";
import { post } from "./api.ts";
import { Icon } from "./ui.tsx";

const DIMENSIONS: [Dimension, string][] = [
  ["pain_intensity", "Pain Intensity"],
  ["buying_intent", "Buying Intent"],
  ["market_demand", "Market Demand"],
  ["competition_gap", "Competition Gap"],
  ["specificity", "Specificity"],
  ["reachability", "Reachability"],
  ["research_backing", "Research Backing"],
  ["evidence_quality", "Evidence Quality"],
];
const VERDICT: Record<ScoredTopic["verdict"], string> = { build: "build", needs_more_evidence: "needs more evidence", skip: "skip" };

export function TopicGate({ runId, path, prompt, shortlist }: { runId: string; path: string; prompt: string; shortlist: Shortlist }) {
  const [weights, setWeights] = useState<Weights>(shortlist.weights);
  const [selected, setSelected] = useState<string | null>(shortlist.recommended);
  const [open, setOpen] = useState<string | null>(null);
  const [trends, setTrends] = useState<TopicDecision["trends"]>([]);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const ranking = useMemo(() => (total > 0 ? rankTopics(shortlist.topics, weights) : undefined), [shortlist.topics, weights, total]);
  const byId = new Map((ranking?.topics ?? shortlist.topics).map((t) => [t.topic.id, t]));
  const listed = (ranking?.shortlist ?? []).map((id) => byId.get(id)!);
  const others = [...byId.values()].filter((t) => !t.skipped_by_filter && !ranking?.shortlist.includes(t.topic.id));
  const blocked = [...byId.values()].filter((t) => t.skipped_by_filter);
  const chosen = selected ? byId.get(selected) : undefined;
  const changedWeights = JSON.stringify(weights) !== JSON.stringify(shortlist.weights);

  async function upload(file: File) {
    setError(undefined);
    try {
      const data = parseTrendsCsv(await file.text());
      setTrends((ts) => [...ts.filter((t) => !(t.topic_id === selected && t.file === file.name)), { topic_id: selected!, file: file.name, data }]);
    } catch (e) {
      setError(`${file.name}: ${(e as Error).message}`);
    }
  }

  async function send(approve: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      if (approve) {
        const edited: TopicDecision = { selected: selected!, weights, trends: trends.filter((t) => t.topic_id === selected) };
        await post(`/api/runs/${runId}/approve`, { path, edited, ...(note.trim() ? { note: note.trim() } : {}) });
      } else await post(`/api/runs/${runId}/reject`, { path, note });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const card = (t: ScoredTopic, rank?: number) => (
    <li key={t.topic.id} className={`topic${selected === t.topic.id ? " is-selected" : ""}`}>
      <label className="topic-pick">
        <input type="radio" name="topic" checked={selected === t.topic.id} onChange={() => setSelected(t.topic.id)} disabled={!!t.skipped_by_filter} />
        <span className="topic-main">
          <span className="topic-title">
            {rank !== undefined && <span className="mono muted">{rank}.</span>} {t.topic.title}
            {t.topic.id === ranking?.recommended && <span className="badge s-done">recommended</span>}
          </span>
          <span className="muted small">{t.topic.audience}</span>
          <span className="small">
            {t.total !== null && <b className="mono">{t.total.toFixed(2)}</b>} <span className={`verdict v-${t.verdict}`}>{t.skipped_by_filter ?? VERDICT[t.verdict]}</span>
          </span>
        </span>
      </label>
      {!t.skipped_by_filter && (
        <button type="button" className="link small" aria-expanded={open === t.topic.id} onClick={() => setOpen(open === t.topic.id ? null : t.topic.id)}>
          {open === t.topic.id ? "Hide scores" : "Show scores and Sources"}
        </button>
      )}
      {open === t.topic.id && (
        <dl className="topic-scores">
          {DIMENSIONS.map(([d, label]) => {
            const s = t.dimensions[d];
            return s ? (
              <div key={d}>
                <dt>
                  {label} <b className="mono">{s.score}</b>
                </dt>
                <dd className="small">
                  {s.reason}
                  <span className="topic-cites">
                    {s.source_ids.map((id) => {
                      const ref = shortlist.sources[id];
                      return ref?.url ? (
                        <a key={id} className="mono" href={ref.url} target="_blank" rel="noreferrer" title={`${ref.title} (${ref.tier})`}>
                          {id}
                        </a>
                      ) : (
                        <span key={id} className="mono" title={ref?.title}>
                          {id}
                        </span>
                      );
                    })}
                  </span>
                </dd>
              </div>
            ) : null;
          })}
        </dl>
      )}
    </li>
  );

  return (
    <section className="gate" aria-labelledby="gate-title">
      <header className="gate-head">
        <span className="gate-mark">
          <Icon name="gate" />
        </span>
        <div>
          <h2 id="gate-title" className="gradient-text">
            Choose the Topic
          </h2>
          <p className="gate-prompt">{prompt}</p>
        </div>
      </header>

      <div className="gate-doc topic-doc">
        {ranking?.short_of_minimum && <p className="notice small">Only {ranking.shortlist.length} Topics reached the Shortlist; the target is at least 5.</p>}
        {listed.length ? <ol className="topic-list">{listed.map((t, i) => card(t, i + 1))}</ol> : <p className="muted">No Topic scored high enough to shortlist.</p>}
        {others.length > 0 && (
          <details>
            <summary>Other Topics you can pick instead ({others.length})</summary>
            <ul className="topic-list">{others.map((t) => card(t))}</ul>
          </details>
        )}
        {blocked.length > 0 && (
          <details>
            <summary>Blocked by the hard filter ({blocked.length})</summary>
            <ul className="topic-list">{blocked.map((t) => card(t))}</ul>
          </details>
        )}
      </div>

      <details className="weights">
        <summary>Weights{changedWeights ? " (changed)" : ""}</summary>
        <div className="weights-grid">
          {DIMENSIONS.map(([d, label]) => (
            <label key={d} className="field">
              <span className="field-label">{label}</span>
              <input type="number" min={0} step={1} inputMode="numeric" value={weights[d]} onChange={(e) => setWeights({ ...weights, [d]: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
          ))}
        </div>
        {total <= 0 && <p className="field-error">At least one weight must be above zero.</p>}
        <button type="button" className="link small" onClick={() => setWeights(DEFAULT_WEIGHTS)}>
          Reset to the defaults
        </button>
      </details>

      {chosen && (
        <div className="trends">
          <label className="field">
            <span className="field-label">Google Trends CSV for “{chosen.topic.title}” (optional)</span>
            <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
          {trends
            .filter((t) => t.topic_id === selected)
            .map((t) => (
              <p key={t.file} className="small">
                <span className="mono">{t.file}</span>: {trendSummary(t.data)}{" "}
                <button type="button" className="link small" onClick={() => setTrends((ts) => ts.filter((x) => x !== t))}>
                  Remove
                </button>
              </p>
            ))}
        </div>
      )}

      {rejecting && (
        <label className="field">
          <span className="field-label">Why are you rejecting every Topic?</span>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="The run stops and keeps this note." />
        </label>
      )}
      {error && <p className="error">{error}</p>}

      <div className="gate-actions">
        {rejecting ? (
          <>
            <button className="danger-solid" disabled={busy || !note.trim()} onClick={() => send(false)}>
              Reject and stop the run
            </button>
            <button disabled={busy} onClick={() => setRejecting(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button className="accent" disabled={busy || !chosen || total <= 0} onClick={() => send(true)}>
              <Icon name="done" />
              {busy ? "Sending…" : chosen ? "Build the selected Topic" : "Pick a Topic"}
            </button>
            <button className="quiet danger-text" disabled={busy} onClick={() => setRejecting(true)}>
              Reject
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function trendSummary(data: Record<string, unknown>): string {
  if (data.type === "timeline") {
    return summarizeTimeline(data as never)
      .map((s) => `${s.term}: average ${s.average}${s.change_pct !== null ? `, ${s.change_pct > 0 ? "+" : ""}${s.change_pct}% first to last year` : ""}`)
      .join("; ");
  }
  const d = data as { top?: unknown[]; rising?: unknown[] };
  return `related queries: ${d.top?.length ?? 0} top, ${d.rising?.length ?? 0} rising`;
}
