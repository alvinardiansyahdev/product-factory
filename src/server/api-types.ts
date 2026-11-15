// Shapes the web server returns. No Node imports: the web app imports these types too.

export type RunState = "running" | "waiting_for_gate" | "paused" | "failed" | "done";
export type StepState = "pending" | "running" | "done" | "failed" | "awaiting_approval";
export type StepKind = "agent" | "script" | "gate" | "foreach";

export type FlowEntry = { id: string; root: string; name: string; description: string; example_input: unknown };

export type RunSummary = {
  run_id: string;
  flow: string;
  root: string;
  state: RunState;
  error?: string;
  resume_after?: string;
  created_at: string;
  updated_at: string;
  driver_pid?: number;
  open_gate?: string;
};

export type StepNode = {
  id: string;
  path: string;
  kind: StepKind;
  label: string;
  state: StepState;
  attempts: number;
  error?: string;
  started_at?: string;
  updated_at?: string;
  // Size of the newest agent stream file; changes while an agent works.
  activity_bytes?: number;
  iterations?: { index: number; steps: StepNode[] }[];
};

export type RunView = { run: RunSummary & { input: unknown; pins: Record<string, string> }; steps: StepNode[] };

export type Activity =
  | { kind: "tool"; name: string; input: string }
  | { kind: "text"; text: string }
  | { kind: "result"; ok: boolean; seconds?: number; cost_usd?: number; error?: string };

export type LogEvent = { at: string; event: string } & Record<string, unknown>;

export type StepDetail = {
  path: string;
  kind: StepKind;
  label: string;
  state: StepState;
  attempts: number;
  error?: string;
  files: { name: string; bytes: number }[];
  output?: unknown;
  log: LogEvent[];
  gate?: { prompt: string; show: unknown; view?: "topic-shortlist" | "blueprint" };
  playbook_trace?: unknown;
  toolbox_calls: Record<string, unknown>[];
  attempts_activity: { attempt: number; events: Activity[] }[];
  rejected: { attempt: number; answer: unknown }[];
};

export type ToolRow = {
  root: string;
  ref: string;
  name: string;
  owner: string;
  version: number;
  status: "draft" | "stable" | "rejected";
  successes: number;
  runs: number;
  hash: string;
  purpose: string;
  created_by: string;
  created_at: string;
  based_on?: string;
  network_reason?: string;
};

export type Candidate = { root: string; tool: string; wanted_by: string[]; needs: string[] };

export type ToolboxView = { tools: ToolRow[]; candidates: Candidate[] };

export type ToolDetail = ToolRow & {
  manifest: unknown;
  code: string;
  tests: string;
  rejected_note?: string;
  uses: { at: string; agent: string; ok: boolean; ms: number; error?: string }[];
};

// Labelling screen: eval cases with the latest run's observations.
export type LabelRow = {
  index: number;
  path: string;
  op: string;
  value: unknown;
  why: string;
  choices?: unknown[];
  labelled_by?: "owner";
  observed?: unknown[];
  failures?: string[];
};
export type CaseView = { id: string; task: string; brief?: string; inputs: string[]; expectations: LabelRow[]; last_pass?: boolean };
export type AgentEvals = { agent: string; cases: CaseView[]; latest?: { file: string; model: string; started_at: string; pass_rate: number; runs: number } };
