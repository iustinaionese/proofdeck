// Everything the pages share: the parsed data, the selected model, the review state with
// its live checks, the reviewed deck, the traces and the export.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { expandSlides } from "../../src/deck/layout/index";
import { contextFromRun, type CheckContext } from "../../src/shared/checks";
import type { ClaimStatus, Deck, EvalData, ModelRun, RunData, Slide } from "../../src/shared/contract";
import { slug } from "./lib/format";
import {
  buildTrace,
  clearDemo,
  liveClaims,
  loadReview,
  loadTraces,
  localStamp,
  resolvedCount,
  saveReview,
  saveTraces,
  type ClaimDecision,
  type Decision,
  type LiveClaim,
  type ReviewStore,
  type Trace,
} from "./lib/review";
import { reviewedDeck } from "./lib/reviewed-deck";

const MODEL_KEY = "proofdeck.model.v1";

export interface AppState {
  run: RunData;
  evalData: EvalData;
  checkCtx: CheckContext;
  canned: boolean;
  modelRun: ModelRun;
  setModel: (model: string) => void;
  live: LiveClaim[];
  liveById: Map<string, LiveClaim>;
  resolved: number;
  total: number;
  allResolved: boolean;
  deck: Deck;
  slides: Slide[];
  statuses: Record<string, ClaimStatus>;
  decide: (claimId: string, decision: Decision | null, extra?: { text?: string; confirmed?: boolean }) => void;
  approveVerified: () => number;
  traces: Trace[];
  exportPptx: () => Promise<void>;
  exporting: boolean;
  exportError: string | null;
  exportFileName: string;
  resetDemo: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

function modelKeyOf(run: ModelRun, clientSlug: string): string {
  const base = run.deckFile.split("/").pop()?.replace(/\.pptx$/i, "") ?? "";
  const key = base.startsWith(`${clientSlug}-`) ? base.slice(clientSlug.length + 1) : base;
  return key || slug(run.label.split(" ")[0] ?? "model");
}

export function AppProvider({ run, evalData, children }: { run: RunData; evalData: EvalData; children: ReactNode }) {
  const runKey = run.meta.generatedAt;
  const checkCtx = useMemo(() => contextFromRun(run), [run]);
  const [modelId, setModelId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(MODEL_KEY);
      if (saved && run.runs.some((r) => r.model === saved)) return saved;
    } catch {
      // ignore
    }
    return run.runs[0]?.model ?? "";
  });
  const [review, setReview] = useState<ReviewStore>(() => loadReview(runKey));
  const [traces, setTraces] = useState<Trace[]>(() => loadTraces());
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const modelRun = run.runs.find((r) => r.model === modelId) ?? run.runs[0]!;
  const modelReview = review.models[modelRun.model];

  const setModel = useCallback((m: string) => {
    setModelId(m);
    setExportError(null);
    try {
      localStorage.setItem(MODEL_KEY, m);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => saveReview(review), [review]);
  useEffect(() => saveTraces(traces), [traces]);

  const live = useMemo(() => liveClaims(modelRun, modelReview, checkCtx), [modelRun, modelReview, checkCtx]);
  const liveById = useMemo(() => new Map(live.map((c) => [c.claim.id, c])), [live]);
  const resolved = resolvedCount(live);
  const total = live.length;
  const allResolved = total > 0 && resolved === total;

  const approval = useMemo(() => {
    if (!allResolved) return undefined;
    const last = Math.max(...live.map((c) => Date.parse(c.decision?.at ?? "") || 0));
    return { at: localStamp(last > 0 ? new Date(last) : new Date()) };
  }, [allResolved, live]);

  const deck = useMemo(() => reviewedDeck(modelRun, live, run.facts, run.series, run.brief, approval), [modelRun, live, run, approval]);
  const slides = useMemo(() => expandSlides(deck, run.facts), [deck, run.facts]);
  const statuses = useMemo(() => Object.fromEntries(live.map((c) => [c.claim.id, c.status])) as Record<string, ClaimStatus>, [live]);

  const update = useCallback(
    (fn: (claims: Record<string, ClaimDecision>) => Record<string, ClaimDecision>) => {
      setReview((prev) => {
        const cur = prev.models[modelRun.model] ?? { claims: {} };
        const claims = fn({ ...cur.claims });
        const startedAt = cur.startedAt ?? new Date().toISOString();
        return { ...prev, models: { ...prev.models, [modelRun.model]: { startedAt, claims } } };
      });
    },
    [modelRun.model],
  );

  const decide = useCallback<AppState["decide"]>(
    (claimId, decision, extra) => {
      update((claims) => {
        if (decision === null) {
          delete claims[claimId];
          return claims;
        }
        claims[claimId] = { decision, at: new Date().toISOString(), ...(extra?.text !== undefined ? { text: extra.text } : {}), ...(extra?.confirmed ? { confirmed: true } : {}) };
        return claims;
      });
    },
    [update],
  );

  const approveVerified = useCallback(() => {
    const ids = live.filter((c) => c.decision === null && c.status === "verified").map((c) => c.claim.id);
    if (ids.length === 0) return 0;
    update((claims) => {
      const at = new Date().toISOString();
      for (const id of ids) claims[id] = { decision: "approved", at };
      return claims;
    });
    return ids.length;
  }, [live, update]);

  // A trace per report: written when every claim is resolved (and again at export).
  const writeTrace = useCallback(
    (exported: boolean) => {
      const startedAt = modelReview?.startedAt;
      if (!startedAt) return;
      setTraces((prev) => {
        const id = `${modelRun.model}|${startedAt}`;
        const existing = prev.find((t) => t.id === id);
        if (existing && !exported && existing.claims === live.length) {
          const fresh = buildTrace(modelRun, runKey, live, startedAt, run.facts, false, existing);
          if (JSON.stringify(fresh) === JSON.stringify(existing)) return prev;
          return prev.map((t) => (t.id === id ? fresh : t));
        }
        const next = buildTrace(modelRun, runKey, live, startedAt, run.facts, exported, existing);
        return existing ? prev.map((t) => (t.id === id ? next : t)) : [...prev, next];
      });
    },
    [modelReview?.startedAt, modelRun, runKey, live, run.facts],
  );

  useEffect(() => {
    if (allResolved) writeTrace(false);
  }, [allResolved, writeTrace]);

  const clientSlug = slug(run.brief.clientName);
  const exportFileName = `${clientSlug}-${modelKeyOf(modelRun, clientSlug)}-aprobat.pptx`;

  const exportPptx = useCallback(async () => {
    if (!allResolved || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const { deckPptxBytes, PPTX_MIME } = await import("../../src/deck/pptx/build");
      const bytes = await deckPptxBytes(deck, run.series, run.facts);
      const blob = new Blob([bytes as unknown as BlobPart], { type: PPTX_MIME });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      writeTrace(true);
    } catch (e) {
      setExportError(`Exportul nu a reușit: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setExporting(false);
    }
  }, [allResolved, exporting, deck, run.series, run.facts, exportFileName, writeTrace]);

  const resetDemo = useCallback(() => {
    clearDemo();
    setReview({ v: 1, runKey, models: {} });
    setTraces([]);
    setExportError(null);
  }, [runKey]);

  const value: AppState = {
    run,
    evalData,
    checkCtx,
    canned: Boolean(run.meta.canned || evalData.canned),
    modelRun,
    setModel,
    live,
    liveById,
    resolved,
    total,
    allResolved,
    deck,
    slides,
    statuses,
    decide,
    approveVerified,
    traces,
    exportPptx,
    exporting,
    exportError,
    exportFileName,
    resetDemo,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Slide position (1-based) and name for a claim's slide in the reviewed deck. */
export function slideOf(slides: readonly Slide[], slideId: string): number | null {
  const i = slides.findIndex((s) => s.id === slideId);
  return i >= 0 ? i + 1 : null;
}
