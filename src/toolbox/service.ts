import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Ajv } from "ajv";
import { z } from "zod";
import { Proposal, ref, type Manifest, type ToolVersion } from "./model.ts";
import { CLOSE_MATCH, rank } from "./search.ts";
import type { Sandbox } from "./sandbox.ts";
import { allPrivateShelves, discardStaged, latestUsable, listVersions, privateShelf, readSource, recordUse, register, sharedShelf, stage } from "./store.ts";

// The four operations an agent gets through the toolbox MCP server, scoped to one agent and
// one step directory. Results are plain data; the MCP layer only serializes them.
export type ToolboxContext = { root: string; agent: string; stepDir: string; sandbox: Sandbox; now?: () => Date };

export type SearchHit = { tool: string; shelf: "private" | "shared"; version: number; status: string; purpose: string; score: number };

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): Outcome<never> => ({ ok: false, error });

export const CANDIDATES_FILE = ["toolbox", "promotion-candidates.jsonl"] as const;

export function createToolbox(ctx: ToolboxContext) {
  const now = () => (ctx.now ?? (() => new Date()))().toISOString();
  const mine = privateShelf(ctx.root, ctx.agent);
  const shared = sharedShelf(ctx.root);
  const ajv = new Ajv({ allErrors: true, strict: false });

  const visible = () => latestUsable([...listVersions(mine), ...listVersions(shared)]);
  const shelfName = (v: ToolVersion) => (v.shelf.kind === "shared" ? "shared" : "private");

  function log(op: string, entry: Record<string, unknown>) {
    appendFileSync(join(ctx.stepDir, "toolbox-calls.jsonl"), `${JSON.stringify({ at: now(), agent: ctx.agent, op, ...entry })}\n`);
  }

  // Private Tools shadow shared ones of the same name.
  function resolve(tool: string, version?: number): ToolVersion | undefined {
    for (const shelf of [mine, shared]) {
      const all = listVersions(shelf).filter((v) => v.manifest.name === tool && v.status !== "rejected");
      if (all.length === 0) continue;
      return version === undefined ? all.sort((a, b) => b.manifest.version - a.manifest.version)[0] : all.find((v) => v.manifest.version === version);
    }
    return undefined;
  }

  // Another agent's private Tool matching this need is a shared-shelf candidate (ADR 0004).
  function notePromotionCandidates(need: string) {
    const others = allPrivateShelves(ctx.root).filter((s) => s.kind === "private" && s.agent !== ctx.agent);
    const hits = rank(need, latestUsable(others.flatMap(listVersions))).filter((m) => m.score >= CLOSE_MATCH);
    for (const h of hits) {
      appendFileSync(
        join(ctx.root, ...CANDIDATES_FILE),
        `${JSON.stringify({ at: now(), tool: ref(h.item), wanted_by: ctx.agent, need, score: Number(h.score.toFixed(2)) })}\n`,
      );
    }
  }

  return {
    search(need: string): Outcome<SearchHit[]> {
      const hits = rank(need, visible()).slice(0, 5).map(({ item, score }) => ({
        tool: item.manifest.name,
        shelf: shelfName(item),
        version: item.manifest.version,
        status: item.status,
        purpose: item.manifest.purpose,
        score: Number(score.toFixed(2)),
      })) satisfies SearchHit[];
      if (!hits.some((h) => h.score >= CLOSE_MATCH)) notePromotionCandidates(need);
      log("search", { need, hits: hits.map((h) => `${h.tool}@v${h.version}:${h.score}`) });
      return { ok: true, value: hits };
    },

    describe(tool: string, version?: number) {
      const v = resolve(tool, version);
      if (!v) return fail(`no usable tool '${tool}'${version ? ` v${version}` : ""}`);
      log("describe", { tool: ref(v), hash: v.hash });
      return { ok: true as const, value: { ...v.manifest, status: v.status, successful_runs: v.successes, ...readSource(v) } };
    },

    async run(tool: string, args: unknown, version?: number): Promise<Outcome<unknown>> {
      const v = resolve(tool, version);
      if (!v) return fail(`no usable tool '${tool}'${version ? ` v${version}` : ""}; search first`);
      const validIn = ajv.validate(v.manifest.input_schema, args);
      if (!validIn) return fail(`args do not match ${tool}'s input_schema: ${ajv.errorsText()}`);
      const r = await ctx.sandbox.run(v.dir, args, { workDir: ctx.stepDir, outDir: join(ctx.stepDir, "tool-out"), network: v.manifest.network_reason !== undefined });
      let error = r.ok ? undefined : r.error;
      if (r.ok && !ajv.validate(v.manifest.output_schema, r.output)) error = `output does not match ${tool}'s output_schema: ${ajv.errorsText()}`;
      recordUse(v, { at: now(), agent: ctx.agent, step_dir: ctx.stepDir, ok: error === undefined, ms: r.ms, ...(error ? { error: error.slice(0, 500) } : {}) });
      log("run", { tool: ref(v), hash: v.hash, ok: error === undefined, ms: r.ms });
      return error === undefined && r.ok ? { ok: true, value: r.output } : fail(error ?? "tool failed");
    },

    async propose(input: unknown): Promise<Outcome<{ registered: string; status: string; note: string }>> {
      const parsed = Proposal.safeParse(input);
      if (!parsed.success) return fail(`invalid proposal: ${z.prettifyError(parsed.error)}`);
      const p = parsed.data;
      if (listVersions(shared).some((v) => v.manifest.name === p.tool) && !listVersions(mine).some((v) => v.manifest.name === p.tool)) {
        return fail(`'${p.tool}' is a shared tool; shared tools change only through user promotion. Use it, or propose a private tool under a new name.`);
      }
      const previous = resolve(p.tool);
      const isModification = previous !== undefined && previous.shelf.kind === "private";
      if (!isModification) {
        const close = rank(`${p.tool} ${p.purpose} ${p.tags.join(" ")}`, visible()).find((m) => m.score >= CLOSE_MATCH);
        if (close && p.why_not_existing.trim() === "") {
          log("propose", { tool: p.tool, rejected: "close match", match: ref(close.item) });
          return fail(
            `rejected: '${close.item.manifest.name}' (${shelfName(close.item)}, v${close.item.manifest.version}, score ${close.score.toFixed(2)}) already covers this. ` +
              `Use it, or modify it by proposing under the name '${close.item.manifest.name}', or explain in why_not_existing why it cannot work.`,
          );
        }
      }
      const manifest: Manifest = {
        name: p.tool,
        version: 0,
        purpose: p.purpose,
        tags: p.tags,
        input_schema: p.input_schema,
        output_schema: p.output_schema,
        ...(p.network_reason ? { network_reason: p.network_reason } : {}),
        created_by: ctx.agent,
        created_at: now(),
        ...(isModification ? { based_on: ref(previous) } : {}),
        why_not_existing: p.why_not_existing,
      };
      mkdirSync(mine.dir, { recursive: true });
      const staged = stage(mine, { manifest, code: p.code, tests: p.tests });
      const check = await ctx.sandbox.check(staged);
      if (!check.ok) {
        discardStaged(staged);
        log("propose", { tool: p.tool, rejected: check.stage });
        return fail(`proposal failed ${check.stage} in the sandbox; nothing was registered:\n${check.log}`);
      }
      const v = register(mine, staged, manifest);
      log("propose", { tool: ref(v), hash: v.hash, based_on: manifest.based_on ?? null });
      return {
        ok: true,
        value: { registered: ref(v), status: v.status, note: `Registered as draft; it becomes stable after 3 successful runs. Call toolbox_run with tool '${p.tool}'.` },
      };
    },
  };
}

export type Toolbox = ReturnType<typeof createToolbox>;
