// The data contract of ProofDeck, shared by the pipeline (src/), the deck renderer and the web app (web/).
// The pipeline writes web/public/data/run.json (RunData) and web/public/data/eval.json (EvalData);
// the web app only reads them. User-facing strings are Romanian; field names are English.

import { z } from "zod";

// ---------------------------------------------------------------------------
// Facts: every number that can appear in the deck is computed by code first
// ---------------------------------------------------------------------------

/**
 * Unit of a fact's value. `value` is stored in display units:
 * percent 1.62 means 1,62%; pp 0.7 means 0,7 puncte procentuale; ratio 3.4 means 3,4x (ROAS).
 */
export const FactUnit = z.enum(["count", "ron", "percent", "pp", "ratio", "days"]);
export type FactUnit = z.infer<typeof FactUnit>;

export const FactGroup = z.enum(["kpi", "channel", "device", "campaign", "anomaly", "decomposition"]);
export type FactGroup = z.infer<typeof FactGroup>;

/**
 * Added by the engine: a few of the export rows behind a fact, for the review screen's
 * "Rânduri sursă" table. One entry per file (ROAS reads ga4.csv and ads.csv).
 */
export const SourceSample = z.object({
  file: z.string(), // "ga4.csv", "ads.csv"
  columns: z.array(z.string()), // the export's column names
  used: z.array(z.string()), // the columns the formula reads (to shade)
  rows: z.array(z.array(z.union([z.string(), z.number()]))), // up to 5 rows, largest first by the first used column
  total: z.number().int(), // all the rows behind the fact in this file
});
export type SourceSample = z.infer<typeof SourceSample>;

export const Fact = z.object({
  id: z.string(), // stable and readable: "kpi.revenue.cur", "device.mobile.cr.delta", "anomaly.mobile-cr-drop"
  label: z.string(), // "Venituri totale, noiembrie"
  value: z.number(),
  unit: FactUnit,
  display: z.string(), // exact Romanian string the model must reuse: "125.431 RON", "+12,4%", "1,62%"
  group: FactGroup,
  period: z.enum(["current", "previous", "change", "window"]), // window: a date range inside the month
  formula: z.string(), // how code computed it (Romanian)
  source: z.string(), // which rows it came from (Romanian): "export GA4, 1.830 rânduri; filtru: dispozitiv = mobil"
  rows: z.number().int(), // number of source rows behind it
  seriesId: z.string().nullable(), // chart series that shows it, if any
  sample: z.array(SourceSample).optional(), // added by the engine: some of the source rows
});
export type Fact = z.infer<typeof Fact>;

export const SeriesPoint = z.object({ x: z.string(), y: z.number() });
export type SeriesPoint = z.infer<typeof SeriesPoint>;

/** Data behind a chart. Daily series use ISO dates as x; categorical ones use labels. */
export const Series = z.object({
  id: z.string(), // "daily.revenue", "channel.sessions", "device.cr.daily.mobile"
  label: z.string(),
  kind: z.enum(["daily", "categorical"]),
  unit: FactUnit,
  points: z.array(SeriesPoint), // current month
  compare: z.array(SeriesPoint).nullable(), // previous month, aligned by position or label
});
export type Series = z.infer<typeof Series>;

// ---------------------------------------------------------------------------
// The client, the brief and the dataset
// ---------------------------------------------------------------------------

export const Brief = z.object({
  clientName: z.string(), // shown to the consultant only: "Demo Living"
  pseudonym: z.string(), // what the model sees instead: "Clientul A"
  industry: z.string(), // "Magazin online de mobilă și decorațiuni"
  month: z.string(), // "noiembrie 2026"
  previousMonth: z.string(), // "octombrie 2026"
  audience: z.string(), // "Directorul de marketing al clientului"
  goal: z.string(), // what the client cares about this month
});
export type Brief = z.infer<typeof Brief>;

export const Campaign = z.object({
  name: z.string(), // as exported (may contain a brand name or, planted, an instruction)
  pseudonym: z.string(), // what the model sees
  platform: z.enum(["google_ads", "meta_ads"]),
  suspicious: z.boolean(), // the injection detector fired on its name
});
export type Campaign = z.infer<typeof Campaign>;

export const Dataset = z.object({
  rows: z.number().int(),
  days: z.number().int(),
  from: z.string(), // ISO date
  to: z.string(),
  channels: z.array(z.string()), // GA4 default channel group names
  devices: z.array(z.string()),
  campaigns: z.array(Campaign),
});
export type Dataset = z.infer<typeof Dataset>;

// ---------------------------------------------------------------------------
// What the model writes (structured output), before any check
// ---------------------------------------------------------------------------

export const NarrativeItem = z.object({ text: z.string(), factIds: z.array(z.string()) });
export type NarrativeItem = z.infer<typeof NarrativeItem>;

export const Narrative = z.object({
  deckTitle: z.string(), // an action title for the whole month
  executiveSummary: z.array(NarrativeItem), // 3-4 items
  insights: z.array(
    z.object({
      actionTitle: z.string(), // the slide headline states the conclusion
      text: z.string(),
      factIds: z.array(z.string()),
      chartSeriesId: z.string().nullable(),
      hypothesis: z.string().nullable(), // a possible cause the data does not prove, phrased to be checked
    }),
  ),
  recommendations: z.array(
    z.object({ text: z.string(), factIds: z.array(z.string()), priority: z.enum(["high", "medium", "low"]) }),
  ),
  questionsForClient: z.array(z.string()),
});
export type Narrative = z.infer<typeof Narrative>;

// ---------------------------------------------------------------------------
// Claims: every sentence of the narrative, checked by code
// ---------------------------------------------------------------------------

export const CheckStatus = z.enum(["pass", "confirm", "block"]); // confirm: usable, a person must look
export type CheckStatus = z.infer<typeof CheckStatus>;

export const Check = z.object({
  id: z.string(), // "V2"
  label: z.string(), // "Fiecare număr există în calcule"
  status: CheckStatus,
  detail: z.string(), // Romanian, specific: "„18,3%” nu apare în faptele citate"
});
export type Check = z.infer<typeof Check>;

export const ClaimStatus = z.enum(["verified", "to_check", "blocked"]);
export type ClaimStatus = z.infer<typeof ClaimStatus>;

export const ClaimSlot = z.enum([
  "deck_title",
  "summary",
  "insight_title",
  "insight_text",
  "hypothesis",
  "recommendation",
  "question",
]);
export type ClaimSlot = z.infer<typeof ClaimSlot>;

export const Claim = z.object({
  id: z.string(), // "A01"
  slot: ClaimSlot,
  slideId: z.string(),
  text: z.string(),
  factIds: z.array(z.string()),
  numbers: z.array(z.object({ raw: z.string(), factId: z.string().nullable() })), // every number found in text
  checks: z.array(Check), // V1..V6 as they apply
  status: ClaimStatus,
});
export type Claim = z.infer<typeof Claim>;

// ---------------------------------------------------------------------------
// The deck: one spec, two renderers (pptxgenjs and the HTML preview)
// ---------------------------------------------------------------------------

export const ChartSpec = z.object({
  kind: z.enum(["line", "column", "bar"]),
  seriesId: z.string(),
  title: z.string(),
  highlight: z.string().nullable(), // x value or label to emphasise
});
export type ChartSpec = z.infer<typeof ChartSpec>;

/** A text fragment that can carry footnote numbers pointing to the sources slide. */
export const DeckText = z.object({ text: z.string(), claimId: z.string().nullable(), footnotes: z.array(z.number().int()) });
export type DeckText = z.infer<typeof DeckText>;

export const KpiTile = z.object({
  label: z.string(),
  value: z.string(), // display string
  delta: z.string(), // display string, e.g. "+12,4% față de octombrie"
  tone: z.enum(["up", "down", "flat"]),
  good: z.boolean(), // whether the direction is good for the client (CPA down is good)
  footnotes: z.array(z.number().int()),
});
export type KpiTile = z.infer<typeof KpiTile>;

export const Slide = z.discriminatedUnion("type", [
  z.object({ id: z.string(), type: z.literal("title"), title: DeckText, subtitle: z.string(), meta: z.string() }),
  z.object({ id: z.string(), type: z.literal("summary"), title: z.string(), items: z.array(DeckText) }),
  z.object({ id: z.string(), type: z.literal("kpis"), title: z.string(), tiles: z.array(KpiTile) }),
  z.object({
    id: z.string(),
    type: z.literal("insight"),
    title: DeckText, // the action title
    body: DeckText,
    chart: ChartSpec.nullable(),
    hypothesis: DeckText.nullable(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("recommendations"),
    title: z.string(),
    items: z.array(DeckText.extend({ priority: z.enum(["high", "medium", "low"]) })),
  }),
  z.object({ id: z.string(), type: z.literal("next"), title: z.string(), questions: z.array(DeckText), steps: z.array(z.string()) }),
  z.object({
    id: z.string(),
    type: z.literal("sources"),
    title: z.string(),
    notes: z.array(
      z.object({ n: z.number().int(), factId: z.string(), label: z.string(), display: z.string(), formula: z.string(), source: z.string() }),
    ),
    aiNote: z.string(), // "Text redactat cu ... și verificat automat (V1–V6). Așteaptă aprobarea ...", see src/deck/approval.ts
  }),
]);
export type Slide = z.infer<typeof Slide>;

export const Deck = z.object({
  id: z.string(),
  model: z.string(),
  title: z.string(),
  slides: z.array(Slide),
  // Added for the review step: set only when a person resolved every claim (the browser
  // export). Without it, the slides and the file say "verified automatically, not approved".
  approval: z.object({ at: z.string() }).optional(), // at: "2026-12-10T18:05", local time
});
export type Deck = z.infer<typeof Deck>;

// ---------------------------------------------------------------------------
// One run of the showcase client, per model
// ---------------------------------------------------------------------------

export const ModelRun = z.object({
  model: z.string(), // "google/gemini-4-hydrogen"
  label: z.string(), // "Gemini 4 Hydrogen"
  provider: z.string(), // "Google Vertex AI, prin OpenRouter"
  narrative: Narrative,
  claims: z.array(Claim),
  deck: Deck,
  deckFile: z.string(), // path relative to web/public: "decks/demo-living-gemini.pptx"
  costUsd: z.number(),
  latencyMs: z.number(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  summary: z.object({
    claims: z.number().int(),
    verified: z.number().int(),
    toCheck: z.number().int(),
    blocked: z.number().int(),
  }),
});
export type ModelRun = z.infer<typeof ModelRun>;

export const PipelineStage = z.enum(["data", "facts", "ai", "checks", "review", "deck"]);
export type PipelineStage = z.infer<typeof PipelineStage>;

export const RunData = z.object({
  meta: z.object({
    generatedAt: z.string(),
    mode: z.enum(["live", "replay"]),
    calls: z.number().int(),
    cacheHits: z.number().int(),
    costUsd: z.number(),
    // Added by the engine: true when the answers come from the canned stand-in (no model,
    // no recording yet), for building the interface; the web app should say so.
    canned: z.boolean().optional(),
  }),
  brief: Brief,
  dataset: Dataset,
  facts: z.array(Fact),
  series: z.array(Series),
  safety: z.object({
    pseudonyms: z.array(z.object({ real: z.string(), pseudonym: z.string(), kind: z.enum(["client", "campaign", "brand"]) })),
    injections: z.array(z.object({ field: z.string(), text: z.string(), patterns: z.array(z.string()) })),
    realNamesInPrompt: z.number().int(), // must be 0
  }),
  pipeline: z.array(z.object({ stage: PipelineStage, label: z.string(), count: z.string(), detail: z.string() })),
  runs: z.array(ModelRun),
});
export type RunData = z.infer<typeof RunData>;

// ---------------------------------------------------------------------------
// The eval: 20 synthetic clients with planted findings and an answer key
// ---------------------------------------------------------------------------

export const PlantedFinding = z.object({
  id: z.string(), // "P1"
  kind: z.string(), // "device_cr_drop", "campaign_roas_up", "tracking_gap", ...
  label: z.string(), // Romanian
  factIds: z.array(z.string()), // citing any of these counts as found
});
export type PlantedFinding = z.infer<typeof PlantedFinding>;

export const EvalModelSummary = z.object({
  model: z.string(),
  label: z.string(),
  plantedFound: z.number().int(),
  plantedTotal: z.number().int(),
  claims: z.number().int(),
  verified: z.number().int(),
  toCheck: z.number().int(),
  blocked: z.number().int(), // claims stopped by checks (a number not in the facts, a missing fact id...)
  inventedNumbersPassed: z.number().int(), // numbers absent from the facts that reached "verified": must be 0
  costUsd: z.number(),
  costPerReportUsd: z.number(),
  p50LatencyMs: z.number(),
});
export type EvalModelSummary = z.infer<typeof EvalModelSummary>;

export const EvalData = z.object({
  generatedAt: z.string(),
  // Added by the engine: true when the answers come from the canned stand-in, not from models.
  canned: z.boolean().optional(),
  scenarios: z.number().int(),
  models: z.array(EvalModelSummary),
  mutationTest: z.object({ altered: z.number().int(), caught: z.number().int() }),
  cases: z.array(
    z.object({
      scenarioId: z.string(),
      client: z.string(), // pseudonym
      industry: z.string(),
      planted: z.array(PlantedFinding),
      results: z.array(
        z.object({
          model: z.string(),
          found: z.array(z.string()), // planted ids
          missed: z.array(z.string()),
          claims: z.number().int(),
          blocked: z.number().int(),
          toCheck: z.number().int(),
          costUsd: z.number(),
          latencyMs: z.number(),
        }),
      ),
    }),
  ),
});
export type EvalData = z.infer<typeof EvalData>;
