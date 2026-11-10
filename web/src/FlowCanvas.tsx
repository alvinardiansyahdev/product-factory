import { Fragment, useState } from "react";
import type { StepNode, StepState } from "../../src/server/api-types.ts";
import { duration, Icon, useNow, type IconName } from "./ui.tsx";

const ICON: Record<StepState, IconName> = { done: "done", running: "running", awaiting_approval: "gate", failed: "failed", pending: "pending" };
const KIND: Record<StepNode["kind"], string> = { agent: "Agent", script: "Script", gate: "Your decision", foreach: "For each" };

function statusLine(n: StepNode, now: number): string {
  const since = n.started_at ? Date.parse(n.started_at) : undefined;
  switch (n.state) {
    case "running":
      return since ? `working · ${duration(now - since)}` : "working";
    case "awaiting_approval":
      return since && now - since >= 60_000 ? `needs you · ${duration(now - since)}` : "needs you";
    case "done": {
      const took = since && n.updated_at && n.kind !== "gate" ? Date.parse(n.updated_at) - since : 0;
      return took >= 1000 ? `done · ${duration(took)}` : "done";
    }
    case "failed":
      return n.attempts > 1 ? `failed after ${n.attempts} attempts` : "failed";
    default:
      return "not started";
  }
}

// Worst state among an iteration's steps decides its chip colour.
const RANK: StepState[] = ["failed", "awaiting_approval", "running", "pending", "done"];
const iterationState = (steps: StepNode[]): StepState => RANK.find((s) => steps.some((n) => n.state === s)) ?? "pending";

export function FlowCanvas({ steps, selected, onSelect }: { steps: StepNode[]; selected?: string | undefined; onSelect: (path: string) => void }) {
  const now = useNow(1000, JSON.stringify(steps).includes('"running"') || JSON.stringify(steps).includes('"awaiting_approval"'));
  return (
    <div className="canvas" role="list" aria-label="Flow steps">
      {steps.map((n, i) => (
        <Fragment key={n.path}>
          {i > 0 && <Edge from={steps[i - 1]!} to={n} />}
          {n.kind === "foreach" ? <ForeachGroup node={n} selected={selected} onSelect={onSelect} now={now} /> : <Node node={n} selected={selected} onSelect={onSelect} now={now} />}
        </Fragment>
      ))}
    </div>
  );
}

function Edge({ from, to }: { from: StepNode; to: StepNode }) {
  const live = to.state === "running" || to.state === "awaiting_approval";
  return <span className={`edge${from.state === "done" ? " edge-done" : ""}${live ? " edge-live" : ""}`} aria-hidden />;
}

function Node({ node: n, selected, onSelect, now }: { node: StepNode; selected?: string | undefined; onSelect: (p: string) => void; now: number }) {
  return (
    <button role="listitem" className={`node s-${n.state} k-${n.kind}`} aria-current={n.path === selected ? "step" : undefined} onClick={() => onSelect(n.path)} data-path={n.path}>
      <span className="node-kind">{KIND[n.kind]}</span>
      <span className="node-title">{n.id}</span>
      <span className="node-sub">{n.label}</span>
      <span className="node-status">
        <Icon name={ICON[n.state]} />
        {statusLine(n, now)}
      </span>
    </button>
  );
}

function ForeachGroup({ node: n, selected, onSelect, now }: { node: StepNode; selected?: string | undefined; onSelect: (p: string) => void; now: number }) {
  const its = n.iterations ?? [];
  const fromSelection = selected?.startsWith(`${n.path}/`) ? Number(selected.split("/")[1]) : undefined;
  const busiest = its.find((it) => ["running", "awaiting_approval", "failed"].includes(iterationState(it.steps)))?.index;
  const [picked, setPicked] = useState<number>();
  const index = fromSelection ?? picked ?? busiest ?? its.at(-1)?.index;
  const current = its.find((it) => it.index === index);
  const done = its.filter((it) => iterationState(it.steps) === "done").length;
  return (
    <div role="listitem" className={`group s-${n.state}`} data-path={n.path}>
      <div className="group-head">
        <span className="node-kind">{KIND.foreach}</span>
        <span className="group-title">{n.id}</span>
        <span className="muted group-count">{its.length === 0 ? "items not ready yet" : `${done} of ${its.length} items done`}</span>
      </div>
      {its.length > 0 && (
        <div className="chips" role="tablist" aria-label={`${n.id} items`}>
          {its.map((it) => (
            <button
              key={it.index}
              role="tab"
              aria-selected={it.index === index}
              className={`chip s-${iterationState(it.steps)}`}
              onClick={() => {
                setPicked(it.index);
                onSelect(it.steps[0]!.path);
              }}
            >
              #{it.index + 1}
            </button>
          ))}
        </div>
      )}
      <div className="group-body">
        {current ? (
          current.steps.map((c, i) => (
            <Fragment key={c.path}>
              {i > 0 && <Edge from={current.steps[i - 1]!} to={c} />}
              <Node node={c} selected={selected} onSelect={onSelect} now={now} />
            </Fragment>
          ))
        ) : (
          <span className="muted group-empty">Runs once per item after the earlier steps finish.</span>
        )}
      </div>
    </div>
  );
}
