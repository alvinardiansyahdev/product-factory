import type { Blueprint } from "../../src/schemas/flow-b.ts";
import { GateCard } from "./GateCard.tsx";

type Shown = { blueprint: Blueprint; topic: { id: string; title: string }; flow_a_run: string; sources: { id: string; title: string; tier?: { tier: string } }[] };
type Evidenced = { text: string; source_ids: string[]; gap: boolean };

function Cites({ ids, sources }: { ids: string[]; sources: Shown["sources"] }) {
  if (!ids.length) return null;
  return (
    <span className="bp-cites">
      {ids.map((id) => {
        const s = sources.find((x) => x.id === id);
        return (
          <abbr key={id} title={s ? `${s.title}${s.tier ? ` (${s.tier.tier})` : ""}` : "not in sources.json"}>
            {id}
          </abbr>
        );
      })}
    </span>
  );
}

function Part({ label, part, sources }: { label: string; part: Evidenced; sources: Shown["sources"] }) {
  return (
    <div className="doc-field">
      <dt>{label}</dt>
      <dd>
        {part.gap && <span className="badge s-failed bp-gap">gap</span>} {part.text} <Cites ids={part.source_ids} sources={sources} />
      </dd>
    </div>
  );
}

// The Blueprint read as a document, above the generic review/edit card that approves it.
export function BlueprintGate({ runId, path, prompt, show }: { runId: string; path: string; prompt: string; show: Shown }) {
  const bp = show.blueprint;
  const flagged = bp.promise.claim_check.filter((c) => c.review_flag || c.verdict !== "keep");
  return (
    <div className="bp">
      <section className="side-card doc bp-doc" aria-label="Blueprint">
        <p className="muted small">
          {show.topic.id} · {show.topic.title}
        </p>
        <h2 className="bp-promise">{bp.promise.sentence}</h2>
        <p>
          <b>USP.</b> {bp.promise.usp}
        </p>

        <h3 className="doc-heading">Who</h3>
        <p>
          {bp.audience.who} <span className="badge">{bp.audience.verdict.replace("_", " ")}</span>
        </p>
        <ol className="doc-list">
          {bp.audience.ladder.map((r, i) => (
            <li key={i}>
              <b>{r.rung}:</b> {r.who}
            </li>
          ))}
        </ol>

        <h3 className="doc-heading">Point A</h3>
        <dl className="doc-fields">
          <Part label="Feels" part={bp.point_a.feels} sources={show.sources} />
          <Part label="Fears" part={bp.point_a.fears} sources={show.sources} />
          <Part label="Avoids" part={bp.point_a.avoids} sources={show.sources} />
          <Part label="Sees self as" part={bp.point_a.self_image} sources={show.sources} />
          {bp.point_a.failed_fixes.map((f, i) => (
            <Part key={`f${i}`} label="Tried before" part={f} sources={show.sources} />
          ))}
          {bp.point_a.doubts.map((f, i) => (
            <Part key={`d${i}`} label="Doubt" part={f} sources={show.sources} />
          ))}
        </dl>

        <h3 className="doc-heading">Point B</h3>
        <dl className="doc-fields">
          <div className="doc-field">
            <dt>Result</dt>
            <dd>{bp.point_b.result}</dd>
          </div>
          <div className="doc-field">
            <dt>Self-view</dt>
            <dd>{bp.point_b.self_view}</dd>
          </div>
          <div className="doc-field">
            <dt>Seen as</dt>
            <dd>{bp.point_b.observable_as}</dd>
          </div>
          <div className="doc-field">
            <dt>Transformation</dt>
            <dd>{bp.transformation}</dd>
          </div>
          <div className="doc-field">
            <dt>Time</dt>
            <dd>
              {bp.time_to_result.claim} <span className="muted small">{bp.time_to_result.reasoning}</span>
            </dd>
          </div>
          <div className="doc-field">
            <dt>First Win</dt>
            <dd>
              {bp.first_win.what} ({bp.first_win.when}). <span className="muted small">{bp.first_win.if_then}</span>
            </dd>
          </div>
        </dl>

        <h3 className="doc-heading">
          Format: {bp.format.choice === "digital_asset" ? "Digital Asset" : bp.format.choice === "ebook" ? "eBook" : "eBook + Digital Asset"}
        </h3>
        <p className="muted small">{bp.format.reason}</p>
        <ol className="doc-list bp-sections">
          {bp.sections.map((s) => (
            <li key={s.id}>
              <b>
                {s.id} {s.title}
              </b>{" "}
              {s.moves_toward === "first_win" && <span className="badge s-done">first win</span>} <span className="muted small">{s.length}</span>
              <br />
              {s.delivers} <span className="muted small">Ends in: {s.ends_in}</span>
            </li>
          ))}
        </ol>

        {bp.cut_list.length > 0 && (
          <>
            <h3 className="doc-heading">Cut</h3>
            <ul className="doc-list">
              {bp.cut_list.map((c, i) => (
                <li key={i}>
                  <b>{c.topic}:</b> {c.why}
                </li>
              ))}
            </ul>
          </>
        )}

        {(flagged.length > 0 || bp.open_flags.length > 0) && (
          <>
            <h3 className="doc-heading">For you to decide</h3>
            <ul className="doc-list">
              {bp.open_flags.map((f, i) => (
                <li key={`o${i}`}>{f}</li>
              ))}
              {flagged.map((c, i) => (
                <li key={`c${i}`}>
                  <span className="badge s-awaiting_approval">{c.review_flag ?? c.verdict}</span> {c.claim}
                  {c.evidence ? <span className="muted small"> {c.evidence}</span> : <span className="muted small"> No evidence held.</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <GateCard runId={runId} path={path} prompt={prompt} show={show} />
    </div>
  );
}
