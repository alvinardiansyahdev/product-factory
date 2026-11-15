import { useState } from "react";
import { post } from "./api.ts";
import { DocumentView, FieldEditor, Icon, Markdown } from "./ui.tsx";

type Mode = "review" | "edit" | "reject";

type Pair = { agent: string; case_id: string; brief: string; a: unknown[]; b: unknown[] };
type Pick = "A" | "B" | "tie";
const pairsOf = (v: unknown): Pair[] => {
  const evals = v && typeof v === "object" ? (v as { evals?: { compare?: Pair[] } }).evals : undefined;
  return evals?.compare ?? [];
};
const picksOf = (v: unknown) => ((v && typeof v === "object" ? (v as { compare_picks?: Record<string, Pick> }).compare_picks : undefined) ?? {});
const withoutPicks = (v: unknown) => (v && typeof v === "object" ? { ...(v as object), compare_picks: undefined } : v);
const show1 = (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x));

// Blind A/B: the same case run with the published Skill and with the draft, sides hidden.
function ComparePanel({ pairs, picks, onPick }: { pairs: Pair[]; picks: Record<string, Pick>; onPick: (key: string, pick: Pick) => void }) {
  const done = pairs.filter((p) => picks[`${p.agent}/${p.case_id}`]).length;
  return (
    <section className="compare" aria-label="Blind comparison">
      <h3>
        Which answer is better? <span className="muted small">{done} of {pairs.length} picked</span>
      </h3>
      <p className="muted small">Each pair is the same task done with the current Skill and with the new draft. You do not see which is which.</p>
      {pairs.map((p, i) => {
        const key = `${p.agent}/${p.case_id}`;
        return (
          <article key={key} className="compare-pair">
            <p className="compare-brief">
              <span className="muted small">
                {i + 1}/{pairs.length} · {p.agent}
              </span>
              <br />
              {p.brief}
            </p>
            <div className="compare-sides">
              {(["A", "B"] as const).map((side) => (
                <div key={side} className="compare-side">
                  <b>{side}</b>
                  <ul>
                    {(side === "A" ? p.a : p.b).map((x, j) => (
                      <li key={j}>{show1(x)}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="chips" role="radiogroup" aria-label={`Pick for pair ${i + 1}`}>
              {(["A", "tie", "B"] as const).map((pick) => (
                <button key={pick} className="chip choice" role="radio" aria-checked={picks[key] === pick} onClick={() => onPick(key, pick)}>
                  {pick === "tie" ? "Tie" : `${pick} is better`}
                </button>
              ))}
            </div>
          </article>
        );
      })}
    </section>
  );
}

export function GateCard({ runId, path, prompt, show }: { runId: string; path: string; prompt: string; show: unknown }) {
  const [mode, setMode] = useState<Mode>("review");
  const [draft, setDraft] = useState<unknown>(show);
  const [raw, setRaw] = useState<string>();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  let rawError: string | undefined;
  if (raw !== undefined && typeof show !== "string") {
    try {
      JSON.parse(raw);
    } catch (e) {
      rawError = (e as Error).message;
    }
  }
  const value = raw !== undefined && !rawError ? (typeof show === "string" ? raw : JSON.parse(raw)) : draft;
  const changed = JSON.stringify(value) !== JSON.stringify(show);
  // Blind-comparison picks travel with the approval but are not content edits.
  const pairs = pairsOf(show);
  const edited = JSON.stringify(withoutPicks(value)) !== JSON.stringify(withoutPicks(show));
  const pick = (key: string, p: Pick) => setDraft((d: unknown) => ({ ...(d as object), compare_picks: { ...picksOf(d), [key]: p } }));

  async function send(approve: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      if (approve) await post(`/api/runs/${runId}/approve`, { path, ...(changed ? { edited: value } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      else await post(`/api/runs/${runId}/reject`, { path, note });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const discard = () => {
    setDraft(show);
    setRaw(undefined);
    setMode("review");
  };

  return (
    <section className="gate" aria-labelledby="gate-title">
      <header className="gate-head">
        <span className="gate-mark">
          <Icon name="gate" />
        </span>
        <div>
          <h2 id="gate-title" className="gradient-text">Needs your decision</h2>
          <p className="gate-prompt">{prompt}</p>
        </div>
      </header>

      {mode === "edit" ? (
        <div className="gate-edit">
          {typeof show === "string" ? (
            <label className="field">
              <span className="field-label">Content (Markdown)</span>
              <textarea rows={18} value={raw ?? show} onChange={(e) => setRaw(e.target.value)} />
            </label>
          ) : raw === undefined ? (
            <FieldEditor label="Content" value={draft} original={show} onChange={setDraft} />
          ) : (
            <label className="field">
              <span className="field-label">Content (JSON)</span>
              <textarea className="mono" rows={18} value={raw} onChange={(e) => setRaw(e.target.value)} spellCheck={false} />
              {rawError && <span className="field-error">Not valid JSON: {rawError}</span>}
            </label>
          )}
          {typeof show !== "string" && (
            <button type="button" className="link" onClick={() => setRaw(raw === undefined ? JSON.stringify(draft, null, 2) : undefined)} disabled={raw !== undefined && rawError !== undefined}>
              {raw === undefined ? "Advanced: edit as JSON" : "Back to the form"}
            </button>
          )}
        </div>
      ) : (
        <div className={`gate-doc${edited ? " is-edited" : ""}`}>
          {pairs.length > 0 && <ComparePanel pairs={pairs} picks={picksOf(value)} onPick={pick} />}
          {edited && <p className="edited-note">Showing your edited version.</p>}
          {typeof value === "string" ? <Markdown text={value} /> : <DocumentView value={value} />}
        </div>
      )}

      {mode === "review" && (
        <label className="field">
          <span className="field-label">Note (optional; required to publish a draft the auditor rejected or that scores worse)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      )}

      {mode === "reject" && (
        <label className="field">
          <span className="field-label">Why are you rejecting this?</span>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="The run stops and keeps this note." />
        </label>
      )}

      {error && <p className="error">{error}</p>}

      <div className="gate-actions">
        {mode === "reject" ? (
          <>
            <button className="danger-solid" disabled={busy || !note.trim()} onClick={() => send(false)}>
              Reject and stop the run
            </button>
            <button disabled={busy} onClick={() => setMode("review")}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button className="accent" disabled={busy || rawError !== undefined} onClick={() => send(true)}>
              <Icon name="done" />
              {busy ? "Sending…" : edited ? "Approve with my edits" : "Approve"}
            </button>
            {mode === "review" ? (
              <button disabled={busy} onClick={() => setMode("edit")}>
                {changed ? "Keep editing" : "Edit"}
              </button>
            ) : (
              <button disabled={busy || rawError !== undefined} onClick={() => setMode("review")}>
                Preview
              </button>
            )}
            {edited && (
              <button className="quiet" disabled={busy} onClick={discard}>
                Discard edits
              </button>
            )}
            <button className="quiet danger-text" disabled={busy} onClick={() => setMode("reject")}>
              Reject
            </button>
          </>
        )}
      </div>
    </section>
  );
}
