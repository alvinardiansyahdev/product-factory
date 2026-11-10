import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadSkills } from "../core/agents.ts";
import { Tier } from "../sources/model.ts";
import { checkSourcingBar, loadArtifact, renderTrace } from "./lint.ts";
import { findQuote, KnowledgeItem, loadKnowledge, normalize, saveKnowledge, skillRegistry, textSha } from "./skillpack.ts";

export const FORGE_USAGE = `pf forge <command>
  grep <skill> <S###> <regex> [--context N]     find passages in a Source's text
  quote <skill> <S###> --point <text> [--stance supports|qualifies|contradicts] -- <verbatim quote>
  vet <skill> <S###> <T1..T5> --reason <text>   set a tier after reading the Source
  drop <skill> <S###> --reason <text>           exclude an off-topic or unusable Source
  lint [skill]                                  check the sourcing bar
  trace <skill>                                 regenerate trace.md
  verify <skill>                                re-check every quote against the stored texts
(add sources with: pf sources <command> ... --skill <skill>)`;

export async function forgeCli(argv: string[], root: string, workspace: string): Promise<void> {
  const dash = argv.indexOf("--");
  const tail = dash >= 0 ? argv.slice(dash + 1).join(" ") : "";
  const { values, positionals } = parseArgs({
    args: dash >= 0 ? argv.slice(0, dash) : argv,
    allowPositionals: true,
    options: { point: { type: "string" }, stance: { type: "string" }, reason: { type: "string" }, context: { type: "string" } },
  });
  const [command, skillName, sourceId, extra] = positionals;
  const skills = loadSkills(root);
  const skill = () => {
    const s = skillName && skills.get(skillName);
    if (!s) throw new Error(`unknown skill '${skillName ?? ""}'\n${FORGE_USAGE}`);
    return s;
  };
  const text = (id: string | undefined) => {
    const reg = skillRegistry(root, workspace, skill().front.name);
    const t = id && reg.text(id);
    if (!t) throw new Error(`no stored text for ${id ?? "(missing id)"} in ${skill().front.name}; add it with pf sources ... --skill ${skill().front.name}`);
    return { reg, t };
  };

  switch (command) {
    case "grep": {
      const { t } = text(sourceId);
      if (!extra) throw new Error("usage: pf forge grep <skill> <S###> <regex>");
      const re = new RegExp(extra, "i");
      const ctx = Number(values.context ?? 0);
      const hits = t.segments.flatMap((s, i) => (re.test(normalize(s.text)) ? [i] : []));
      for (const i of hits.slice(0, 40)) for (const s of t.segments.slice(Math.max(0, i - ctx), i + ctx + 1)) console.log(`[${s.locator}] ${s.text}\n`);
      console.log(`${hits.length} matching segments of ${t.segments.length}`);
      return;
    }
    case "quote": {
      const { reg, t } = text(sourceId);
      if (!values.point || !tail) throw new Error("usage: pf forge quote <skill> <S###> --point <text> -- <verbatim quote>");
      const hit = findQuote(t.segments, tail);
      if (!hit) throw new Error(`quote not found verbatim in ${sourceId}; copy it exactly from pf forge grep output`);
      const s = skill();
      const items = loadKnowledge(s.dir);
      const dupe = items.find((k) => k.source_id === sourceId && normalize(k.quote) === hit.quote);
      if (dupe) throw new Error(`already recorded as ${dupe.id}`);
      const n = Math.max(0, ...items.map((k) => Number(k.id.slice(1)))) + 1;
      const item = KnowledgeItem.parse({
        id: `K${String(n).padStart(3, "0")}`,
        source_id: sourceId,
        locator: hit.locator,
        quote: hit.quote,
        point: values.point,
        stance: values.stance ?? "supports",
        text_sha: textSha(t.segments),
      });
      saveKnowledge(s.dir, [...items, item]);
      console.log(`${item.id} ${sourceId} ${item.locator} (${reg.get(sourceId!)?.title.slice(0, 60)})`);
      return;
    }
    case "vet": {
      const reg = skillRegistry(root, workspace, skill().front.name);
      const tier = Tier.parse(extra);
      if (!sourceId || !values.reason) throw new Error("usage: pf forge vet <skill> <S###> <T1..T5> --reason <text>");
      reg.setTier(sourceId, { tier, reason: values.reason, by: "gen0" });
      reg.save();
      console.log(`${sourceId} -> ${tier}`);
      return;
    }
    case "drop": {
      const reg = skillRegistry(root, workspace, skill().front.name);
      if (!sourceId || !values.reason) throw new Error("usage: pf forge drop <skill> <S###> --reason <text>");
      reg.exclude(sourceId, values.reason);
      reg.save();
      console.log(`${sourceId} excluded: ${values.reason}`);
      return;
    }
    case "lint": {
      const targets = skillName ? [skill()] : [...skills.values()].filter((s) => s.front.status !== "stub");
      let bad = 0;
      for (const s of targets) {
        const r = checkSourcingBar(loadArtifact(s));
        const types = Object.entries(r.types).map(([k, v]) => `${k}=${v}`).join(" ");
        console.log(`${r.problems.length ? "FAIL" : "PASS"} ${s.front.name} [${s.front.status}]: ${r.rules} rules, ${r.knowledge_items} items, ${r.cited_sources} cited sources (${types || "none"})`);
        for (const p of r.problems) console.log(`  - ${p}`);
        if (r.problems.length) bad++;
      }
      if (bad) process.exitCode = 1;
      return;
    }
    case "trace": {
      const s = skill();
      writeFileSync(join(s.dir, "trace.md"), renderTrace(loadArtifact(s)));
      console.log(`wrote ${join(s.dir, "trace.md")}`);
      return;
    }
    case "verify": {
      const s = skill();
      const reg = skillRegistry(root, workspace, s.front.name);
      let bad = 0;
      for (const k of loadKnowledge(s.dir)) {
        const t = reg.text(k.source_id);
        const problem = !t ? "text not stored locally" : !findQuote(t.segments, k.quote) ? "quote no longer found" : textSha(t.segments) !== k.text_sha ? "source text changed since quoting (quote still found)" : "";
        if (problem) {
          console.log(`${k.id} ${k.source_id}: ${problem}`);
          if (problem !== "source text changed since quoting (quote still found)") bad++;
        }
      }
      console.log(bad ? `${bad} quotes not verified` : "every quote verified against its source text");
      if (bad) process.exitCode = 1;
      return;
    }
    default:
      throw new Error(FORGE_USAGE);
  }
}
