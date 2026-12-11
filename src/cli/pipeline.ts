// Shared by the report, eval and build:data commands: options, the gateway, the
// datasets, the recordings check, and the showcase and eval runs.
//
//   --mode replay   (default) recorded answers only; no network, no key
//   --mode live     calls OpenRouter for every request without a recording, and records it
//   --refresh       with --mode live: call again even when a recording exists
//   --canned        a template stand-in instead of models, for building the interface;
//                   its output is marked canned and is never presented as model output

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CannedGateway } from "../ai/canned.js";
import { describeKey, openRouterKey } from "../ai/env.js";
import { FatalGatewayError, MissingRecordingError, RecordingGateway, type Gateway, type Mode, type NarrativeRequest } from "../ai/gateway.js";
import { estimateCostUsd, MODELS, type ModelSpec } from "../ai/models.js";
import { readAnswerKey, readClient } from "../data/io.js";
import { buildDeck } from "../deck/spec.js";
import { renderDeckPptx } from "../deck/pptx/index.js";
import { CallFailures, inPool, type EvalCase } from "../eval/evaluate.js";
import { buildRunData, deckFileFor } from "../narrative/run.js";
import { prepareClient, runModel, summarize, type ModelResult, type PreparedClient } from "../narrative/report.js";
import type { Deck, RunData } from "../shared/contract.js";
import { argValue, hasFlag } from "./args.js";
import { PATHS } from "./paths.js";

export interface CliOptions {
  mode: Mode;
  refresh: boolean;
  canned: boolean;
}

export function cliOptions(): CliOptions {
  const mode = argValue("--mode") ?? "replay";
  if (mode !== "replay" && mode !== "live") throw new Error(`--mode must be replay or live, not "${mode}"`);
  const canned = hasFlag("--canned");
  if (canned && mode === "live") throw new Error("--canned and --mode live exclude each other");
  return { mode, refresh: hasFlag("--refresh"), canned };
}

export function makeGateway(o: CliOptions): Gateway {
  if (o.canned) {
    console.warn("NOTE: --canned: the answers come from a template stand-in, not from a model. The output is marked canned.");
    return new CannedGateway();
  }
  if (o.mode === "live") console.log(`  live mode: ${describeKey(openRouterKey(PATHS.env))}`);
  return new RecordingGateway({
    mode: o.mode,
    cacheDir: PATHS.aiCache,
    refresh: o.refresh,
    apiKey: () => openRouterKey(PATHS.env)?.value ?? null,
  });
}

export function loadEvalCases(): EvalCase[] {
  const index = JSON.parse(readFileSync(join(PATHS.eval, "index.json"), "utf8")) as { id: string }[];
  return index.map((s) => ({ data: readClient(join(PATHS.eval, s.id)), answerKey: readAnswerKey(join(PATHS.eval, s.id)) }));
}

export function requestsFor(preps: readonly PreparedClient[], models: readonly ModelSpec[] = MODELS): NarrativeRequest[] {
  return preps.flatMap((p) => models.map((model) => ({ model, prompt: p.prompt })));
}

/** Rough cost of recording these calls: about 3,5 characters a token in, 4.000 tokens out (answer and reasoning). */
export function estimateRecording(requests: readonly NarrativeRequest[]): { calls: number; usd: number } {
  const usd = requests.reduce((s, r) => s + estimateCostUsd(r.model, (r.prompt.system.length + r.prompt.user.length) / 3.5, 4_000), 0);
  return { calls: requests.length, usd };
}

/**
 * Replay needs every answer on disk. When some are missing, say how many and the exact
 * command that records them, once, and stop before any work is done.
 */
export function ensureRecorded(gateway: Gateway, requests: readonly NarrativeRequest[], command: string, mode: Mode): void {
  if (gateway.kind !== "recorded" || mode !== "replay") return;
  const missing = requests.filter((r) => !gateway.has(r));
  if (!missing.length) return;
  const est = estimateRecording(missing);
  console.error(
    `Missing ${missing.length} of ${requests.length} model recordings in ${PATHS.aiCache} (replay mode never calls a model).\n` +
      `Record them with:  ${command}\n` +
      `It needs OPENROUTER_API_KEY in .env and makes ${est.calls} calls, about $${est.usd.toFixed(2)} at list prices.`,
  );
  process.exit(1);
}

/** Scratch files are indented for reading; the web app's files are compact, since the browser downloads them. */
export function writeJson(path: string, value: unknown, compact = false): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${compact ? JSON.stringify(value) : JSON.stringify(value, null, 1)}\n`);
}

export interface ShowcaseOutput {
  prep: PreparedClient;
  results: ModelResult[];
  decks: Deck[];
  run: RunData;
}

/** Errors that stop a run at once: retrying the other calls cannot help. */
export const isFatal = (e: unknown) => e instanceof FatalGatewayError || e instanceof MissingRecordingError;

/** Prints a run-stopping error as one message, without a stack trace, and exits with 1. */
export function exitWith(e: unknown): never {
  if (e instanceof CallFailures || e instanceof FatalGatewayError || e instanceof MissingRecordingError) console.error(e.message);
  else console.error(e);
  process.exit(1);
}

export async function runShowcase(gateway: Gateway, o: CliOptions): Promise<ShowcaseOutput> {
  const prep = prepareClient(readClient(PATHS.showcase));
  const results: ModelResult[] = await inPool(MODELS, 2, (m) => runModel(prep, m, gateway), (m) => `${prep.data.sheet.id} ${m.label}`, isFatal);
  const decks = results.map((r) =>
    buildDeck({
      id: `${prep.data.sheet.id}-${r.model.key}`,
      model: r.model,
      sheet: prep.data.sheet,
      narrative: r.narrative,
      claims: r.claims,
      facts: prep.facts.facts,
      series: prep.facts.series,
      focus: prep.facts.focus,
    }),
  );
  const run = buildRunData({ prep, results, decks, mode: o.mode, canned: o.canned, generatedAt: new Date().toISOString() });
  // Scratch copies for inspection: the exact prompt sent, the claims and the deck specs.
  const out = join(PATHS.out, "showcase");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "prompt-system.txt"), prep.prompt.system);
  writeFileSync(join(out, "prompt-user.txt"), prep.prompt.user);
  results.forEach((r, i) => {
    writeJson(join(out, `claims-${r.model.key}.json`), r.claims);
    writeJson(join(out, `deck-${r.model.key}.json`), decks[i]);
  });
  return { prep, results, decks, run };
}

/** Writes each deck with the deck agent's renderer, to web/public/decks/<client>-<model>.pptx. */
export async function renderDecks(s: ShowcaseOutput): Promise<string[]> {
  const files: string[] = [];
  for (let i = 0; i < s.results.length; i++) {
    const file = join("web/public", deckFileFor(s.prep.data.sheet.id, s.results[i]!.model.key));
    await renderDeckPptx(s.decks[i]!, s.prep.facts.series, s.prep.facts.facts, file);
    files.push(file);
  }
  return files;
}

export function describeResult(r: ModelResult): string {
  const s = summarize(r.claims);
  const how = r.call.servedBy === "canned" ? "canned" : r.call.replayed ? "replayed" : `live via ${r.call.servedBy}`;
  const issues = r.schemaError ? `; schema: ${r.schemaError}` : r.shapeIssues.length ? `; shape: ${r.shapeIssues.join(", ")}` : "";
  return `${r.model.label}: ${s.claims} claims (${s.verified} verified, ${s.toCheck} to check, ${s.blocked} blocked), $${r.call.costUsd.toFixed(4)}, ${(r.call.latencyMs / 1000).toFixed(1)} s, ${how}${issues}`;
}
