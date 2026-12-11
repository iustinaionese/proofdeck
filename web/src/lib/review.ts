// The review state: per model and per claim, what the person decided. Persisted in
// localStorage, so a reload keeps it; a trace per report feeds the adoption KPIs.

import { checkClaim, checkFigures, type CheckContext } from "../../../src/shared/checks";
import type { Check, Claim, ClaimStatus, Fact, ModelRun } from "../../../src/shared/contract";

export type Decision = "approved" | "confirmed" | "edited" | "rejected";

export interface ClaimDecision {
  decision: Decision;
  /** The person's text, for "edited". */
  text?: string;
  /** An edit saved while V4 asked for a person: the person confirmed it. */
  confirmed?: boolean;
  at: string;
}

export interface ModelReview {
  startedAt?: string;
  claims: Record<string, ClaimDecision>;
}

export interface ReviewStore {
  v: 1;
  /** run.meta.generatedAt: a new run makes old decisions meaningless. */
  runKey: string;
  models: Record<string, ModelReview>;
}

export interface Trace {
  id: string;
  runKey: string;
  model: string;
  label: string;
  startedAt: string;
  finishedAt: string;
  minutes: number;
  claims: number;
  approvedAsIs: number;
  confirmed: number;
  edited: number;
  rejected: number;
  /** Numbers without a fact in what reached the deck: 0 by construction (V2 blocks them). */
  unsourced: number;
  exported: boolean;
}

export const REVIEW_KEY = "proofdeck.review.v1";
export const TRACES_KEY = "proofdeck.traces.v1";

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the demo still works, it just forgets on reload.
  }
}

export function loadReview(runKey: string): ReviewStore {
  const raw = readJson(REVIEW_KEY) as Partial<ReviewStore> | null;
  if (raw && raw.v === 1 && raw.runKey === runKey && raw.models && typeof raw.models === "object") {
    return { v: 1, runKey, models: raw.models };
  }
  return { v: 1, runKey, models: {} };
}

export function saveReview(store: ReviewStore): void {
  writeJson(REVIEW_KEY, store);
}

export function loadTraces(): Trace[] {
  const raw = readJson(TRACES_KEY);
  return Array.isArray(raw) ? (raw.filter((t) => t && typeof t === "object" && typeof (t as Trace).id === "string") as Trace[]) : [];
}

export function saveTraces(traces: Trace[]): void {
  writeJson(TRACES_KEY, traces);
}

export function clearDemo(): void {
  try {
    localStorage.removeItem(REVIEW_KEY);
    localStorage.removeItem(TRACES_KEY);
  } catch {
    // nothing to clear
  }
}

/** Local time as "2026-12-10T18:05", the form `deck.approval.at` uses. */
export function localStamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ---------------------------------------------------------------------------
// Claims as the person sees them now
// ---------------------------------------------------------------------------

export interface LiveClaim {
  claim: Claim;
  /** The text now: the person's edit, or the model's sentence. */
  text: string;
  status: ClaimStatus;
  checks: Check[];
  numbers: Claim["numbers"];
  decision: ClaimDecision | null;
  edited: boolean;
}

/** Re-runs the checks on an edited text; unedited claims keep the pipeline's own results. */
export function liveClaims(run: ModelRun, review: ModelReview | undefined, ctx: CheckContext): LiveClaim[] {
  return run.claims.map((claim) => {
    const decision = review?.claims[claim.id] ?? null;
    if (decision?.decision === "edited" && decision.text !== undefined) {
      const r = checkClaim({ slot: claim.slot, text: decision.text, factIds: claim.factIds }, ctx);
      return { claim, text: decision.text, status: r.status, checks: r.checks, numbers: r.numbers, decision, edited: true };
    }
    return { claim, text: claim.text, status: claim.status, checks: claim.checks, numbers: claim.numbers, decision, edited: false };
  });
}

export function resolvedCount(claims: readonly LiveClaim[]): number {
  return claims.filter((c) => c.decision !== null).length;
}

/** What reaches the deck: not rejected, and nothing blocks it. */
export function inDeck(c: LiveClaim): boolean {
  return c.decision?.decision !== "rejected" && c.status !== "blocked";
}

/** The trace of one finished report. */
export function buildTrace(
  run: ModelRun,
  runKey: string,
  claims: readonly LiveClaim[],
  startedAt: string,
  facts: readonly Fact[],
  exported: boolean,
  existing?: Trace,
): Trace {
  const finishedAt = new Date().toISOString();
  const count = (d: Decision) => claims.filter((c) => c.decision?.decision === d).length;
  const byId = new Map(facts.map((f) => [f.id, f]));
  let unsourced = 0;
  for (const c of claims) {
    if (!inDeck(c)) continue;
    const cited = c.claim.factIds.map((id) => byId.get(id)).filter((f): f is Fact => f !== undefined);
    unsourced += checkFigures(c.text, cited, facts).numbers.filter((n) => n.factId === null).length;
  }
  const minutes = Math.max(0, (Date.parse(finishedAt) - Date.parse(startedAt)) / 60000);
  return {
    id: existing?.id ?? `${run.model}|${startedAt}`,
    runKey,
    model: run.model,
    label: run.label,
    startedAt,
    finishedAt: existing && !exported ? existing.finishedAt : finishedAt,
    minutes: existing && !exported ? existing.minutes : Math.round(minutes * 10) / 10,
    claims: claims.length,
    approvedAsIs: count("approved"),
    confirmed: count("confirmed"),
    edited: count("edited"),
    rejected: count("rejected"),
    unsourced,
    exported: exported || (existing?.exported ?? false),
  };
}
