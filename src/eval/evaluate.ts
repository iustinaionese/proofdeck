// The eval: 20 synthetic clients x 2 models, scored against the planted answer keys.
//
// - A planted finding counts as found when at least one claim that is verified or
//   to_check cites one of the finding's fact ids. A blocked claim finds nothing.
// - inventedNumbersPassed counts numbers in verified claims that stand for no fact of
//   the client at all (dates, years and small counts aside). V2 should make it 0; it is
//   counted again here, independently, because it is the number that matters most.
// - The mutation test alters one number in every verified claim and runs V2 again.

import type { Gateway } from "../ai/gateway.js";
import type { ModelSpec } from "../ai/models.js";
import type { AnswerKeyFinding, ClientData } from "../data/types.js";
import { numbersAbsentFromFacts, runMutationTest } from "../shared/checks.js";
import type { EvalData, EvalModelSummary } from "../shared/contract.js";
import { prepareClient, runModel, type ModelResult, type PreparedClient } from "../narrative/report.js";

export interface EvalCase {
  data: ClientData;
  answerKey: AnswerKeyFinding[];
}

export interface CaseRun {
  prep: PreparedClient;
  answerKey: AnswerKeyFinding[];
  results: ModelResult[];
}

export function foundFindings(result: ModelResult, key: readonly AnswerKeyFinding[]): { found: string[]; missed: string[] } {
  const cited = new Set(result.claims.filter((c) => c.status !== "blocked").flatMap((c) => c.factIds));
  const found = key.filter((k) => k.factIds.some((id) => cited.has(id))).map((k) => k.id);
  return { found, missed: key.map((k) => k.id).filter((id) => !found.includes(id)) };
}

export function inventedNumbersPassed(result: ModelResult, prep: PreparedClient): number {
  return result.claims.filter((c) => c.status === "verified").reduce((n, c) => n + numbersAbsentFromFacts(c.text, prep.facts.facts).length, 0);
}

const median = (xs: readonly number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Some calls failed; the others were recorded, so running the same command again retries only these. */
export class CallFailures extends Error {
  constructor(readonly failures: { what: string; error: string }[]) {
    super(`${failures.length} model call(s) failed:\n${failures.map((f) => `  ${f.what}: ${f.error}`).join("\n")}\nThe answers that did come back are recorded; run the same command again to retry only these.`);
  }
}

/**
 * Runs `task` on every item, `limit` at a time, keeping the order. A fatal error (no key,
 * no credit) stops new work at once; other failures are collected and thrown at the end.
 */
export async function inPool<T, R>(items: readonly T[], limit: number, task: (item: T) => Promise<R>, describe: (item: T) => string, isFatal: (e: unknown) => boolean): Promise<R[]> {
  const out: R[] = new Array(items.length);
  const failures: { what: string; error: string }[] = [];
  let fatal: unknown = null;
  let next = 0;
  const worker = async () => {
    while (fatal === null && next < items.length) {
      const i = next++;
      try {
        out[i] = await task(items[i]!);
      } catch (e) {
        if (isFatal(e)) fatal = e;
        else failures.push({ what: describe(items[i]!), error: e instanceof Error ? e.message : String(e) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  if (fatal !== null) throw fatal;
  if (failures.length) throw new CallFailures(failures);
  return out;
}

export interface RunOptions {
  log?: (line: string) => void;
  /** Calls in flight at once; live calls take tens of seconds each. */
  concurrency?: number;
  isFatal?: (e: unknown) => boolean;
}

export async function runCases(cases: readonly EvalCase[], models: readonly ModelSpec[], gateway: Gateway, opts: RunOptions = {}): Promise<CaseRun[]> {
  const log = opts.log ?? (() => {});
  const preps = cases.map((c) => prepareClient(c.data));
  const tasks = cases.flatMap((c, i) => models.map((m) => ({ c, prep: preps[i]!, m })));
  const results = await inPool(
    tasks,
    opts.concurrency ?? 4,
    async ({ c, prep, m }) => {
      const r = await runModel(prep, m, gateway);
      const f = foundFindings(r, c.answerKey);
      log(`${c.data.sheet.id} ${m.label}: ${f.found.length}/${c.answerKey.length} found, ${r.claims.length} claims${r.call.replayed ? " (replayed)" : ""}`);
      return r;
    },
    ({ c, m }) => `${c.data.sheet.id} ${m.label}`,
    opts.isFatal ?? (() => false),
  );
  return cases.map((c, i) => ({ prep: preps[i]!, answerKey: c.answerKey, results: results.slice(i * models.length, (i + 1) * models.length) }));
}

export function buildEvalData(runs: readonly CaseRun[], models: readonly ModelSpec[], generatedAt: string, canned: boolean): EvalData {
  const summaries: EvalModelSummary[] = models.map((m) => {
    const mine = runs.map((r) => ({ run: r, result: r.results.find((x) => x.model.id === m.id)! }));
    const claims = mine.flatMap((x) => x.result.claims);
    const cost = mine.reduce((s, x) => s + x.result.call.costUsd, 0);
    return {
      model: m.id,
      label: m.label,
      plantedFound: mine.reduce((n, x) => n + foundFindings(x.result, x.run.answerKey).found.length, 0),
      plantedTotal: mine.reduce((n, x) => n + x.run.answerKey.length, 0),
      claims: claims.length,
      verified: claims.filter((c) => c.status === "verified").length,
      toCheck: claims.filter((c) => c.status === "to_check").length,
      blocked: claims.filter((c) => c.status === "blocked").length,
      inventedNumbersPassed: mine.reduce((n, x) => n + inventedNumbersPassed(x.result, x.run.prep), 0),
      costUsd: round6(cost),
      costPerReportUsd: round6(mine.length ? cost / mine.length : 0),
      p50LatencyMs: Math.round(median(mine.map((x) => x.result.call.latencyMs))),
    };
  });
  let altered = 0;
  let caught = 0;
  for (const r of runs) {
    for (const res of r.results) {
      const m = runMutationTest(res.claims, r.prep.facts.facts);
      altered += m.altered;
      caught += m.caught;
    }
  }
  return {
    generatedAt,
    ...(canned ? { canned: true } : {}),
    scenarios: runs.length,
    models: summaries,
    mutationTest: { altered, caught },
    cases: runs.map((r) => ({
      scenarioId: r.prep.data.sheet.id,
      client: r.prep.data.sheet.pseudonym,
      industry: r.prep.data.sheet.industry,
      planted: r.answerKey.map((k) => ({ id: k.id, kind: k.kind, label: k.label, factIds: k.factIds })),
      results: r.results.map((res) => {
        const f = foundFindings(res, r.answerKey);
        return {
          model: res.model.id,
          found: f.found,
          missed: f.missed,
          claims: res.claims.length,
          blocked: res.claims.filter((c) => c.status === "blocked").length,
          toCheck: res.claims.filter((c) => c.status === "to_check").length,
          costUsd: round6(res.call.costUsd),
          latencyMs: Math.round(res.call.latencyMs),
        };
      }),
    })),
  };
}
