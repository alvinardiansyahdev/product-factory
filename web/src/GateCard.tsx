import { useState } from "react";
import { post } from "./api.ts";
import { DocumentView, FieldEditor, Icon, Markdown } from "./ui.tsx";

type Mode = "review" | "edit" | "reject";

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
        <div className={`gate-doc${changed ? " is-edited" : ""}`}>
          {changed && <p className="edited-note">Showing your edited version.</p>}
          {typeof value === "string" ? <Markdown text={value} /> : <DocumentView value={value} />}
        </div>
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
              {busy ? "Sending…" : changed ? "Approve with my edits" : "Approve"}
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
            {changed && (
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
