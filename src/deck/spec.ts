// Narrative + facts + checked claims → the Deck, deterministically. Both renderers
// (pptxgenjs and the HTML preview) draw this one spec.
//
// - Slide order follows docs/research/domain.md: title, summary, KPI tiles, one slide
//   per insight with its chart, recommendations, next steps with the client's
//   questions, sources and method.
// - Blocked claims never reach the deck: a blocked insight title or text drops the
//   slide, a blocked hypothesis drops the hypothesis. Claims a person must confirm stay,
//   and the review screen shows them.
// - Every fact the deck shows gets a footnote number, per deck, from 1, in the order it
//   is first cited; the slides show it as "F<n>" and the sources slide lists it.
// - Claims arrive with real names already restored; the narrative is used only for
//   chart ids and priorities.

import { roMonth, roMonthYear } from "../data/dates.js";
import { aiNoteText } from "./approval.js";
import type { ClientSheet } from "../data/types.js";
import type { ModelSpec } from "../ai/models.js";
import type { ChartSpec, Claim, Deck, DeckText, Fact, KpiTile, Narrative, Series, Slide } from "../shared/contract.js";

export interface DeckInput {
  id: string;
  model: ModelSpec;
  sheet: ClientSheet;
  narrative: Narrative;
  claims: readonly Claim[];
  facts: readonly Fact[];
  series: readonly Series[];
  /** For each fact, the x value of its series it is about (from the facts engine). */
  focus: Readonly<Record<string, string>>;
}

const TILES: { metric: string; label: string; goodWhenUp: boolean }[] = [
  { metric: "revenue", label: "Venit total", goodWhenUp: true },
  { metric: "sessions", label: "Sesiuni", goodWhenUp: true },
  { metric: "cr", label: "Rata de conversie", goodWhenUp: true },
  { metric: "aov", label: "Valoarea medie a comenzii", goodWhenUp: true },
  { metric: "roas", label: "ROAS", goodWhenUp: true },
  { metric: "cpa", label: "Cost per achiziție", goodWhenUp: false },
];

/** Changes this small read as flat on a tile: 1% relative, or 0,05 points for rates. */
const FLAT = { percent: 1, pp: 0.05 };

export function buildDeck(input: DeckInput): Deck {
  const { sheet, claims, narrative } = input;
  const byId = new Map(input.facts.map((f) => [f.id, f]));
  const seriesById = new Map(input.series.map((s) => [s.id, s]));
  const numbers = new Map<string, number>();
  const cite = (ids: readonly string[]): number[] => {
    const out: number[] = [];
    for (const id of ids) {
      if (!byId.has(id)) continue;
      if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
      const n = numbers.get(id)!;
      if (!out.includes(n)) out.push(n);
    }
    return out;
  };
  const shown = (c: Claim | undefined) => c !== undefined && c.status !== "blocked";
  const text = (c: Claim): DeckText => ({ text: c.text, claimId: c.id, footnotes: cite(c.factIds) });
  const month = roMonth(sheet.current.from);
  const prevMonth = roMonth(sheet.previous.from);
  const slides: Slide[] = [];

  // Title. A blocked title falls back to a plain one; the title's own numbers, if any, are its footnotes.
  const titleClaim = claims.find((c) => c.slot === "deck_title");
  const fallbackTitle = `Raport de marketing, ${roMonthYear(sheet.current.from)}`;
  slides.push({
    id: "title",
    type: "title",
    title: shown(titleClaim) ? { text: titleClaim!.text, claimId: titleClaim!.id, footnotes: cite(titleClaim!.numbers.map((n) => n.factId).filter((x): x is string => x !== null)) } : { text: fallbackTitle, claimId: null, footnotes: [] },
    subtitle: `${sheet.name} · raport lunar de marketing, ${roMonthYear(sheet.current.from)}`,
    meta: `Pentru: ${sheet.audience.charAt(0).toLowerCase()}${sheet.audience.slice(1)} · Date: GA4, Google Ads și Meta Ads, ${roMonthYear(sheet.previous.from)} și ${roMonthYear(sheet.current.from)}`,
  });

  slides.push({ id: "summary", type: "summary", title: "Pe scurt", items: claims.filter((c) => c.slot === "summary" && shown(c)).map(text) });

  const tiles: KpiTile[] = [];
  for (const t of TILES) {
    const cur = byId.get(`kpi.${t.metric}.cur`);
    const delta = byId.get(`kpi.${t.metric}.delta`);
    if (!cur || !delta) continue;
    const flat = Math.abs(delta.value) < (delta.unit === "pp" ? FLAT.pp : FLAT.percent);
    const up = delta.value > 0;
    tiles.push({
      label: t.label,
      value: cur.display,
      delta: `${delta.display} față de ${prevMonth}`,
      tone: flat ? "flat" : up ? "up" : "down",
      good: flat || up === t.goodWhenUp,
      footnotes: cite([cur.id, delta.id]),
    });
  }
  slides.push({ id: "kpis", type: "kpis", title: `Indicatorii lunii ${month}`, tiles });

  narrative.insights.forEach((ins, i) => {
    const slideId = `insight-${i + 1}`;
    const title = claims.find((c) => c.slideId === slideId && c.slot === "insight_title");
    const body = claims.find((c) => c.slideId === slideId && c.slot === "insight_text");
    if (!shown(title) || !shown(body)) return;
    const hyp = claims.find((c) => c.slideId === slideId && c.slot === "hypothesis");
    const titleText = text(title!);
    const bodyText = text(body!);
    slides.push({
      id: slideId,
      type: "insight",
      title: titleText,
      body: bodyText,
      chart: chartFor(ins.chartSeriesId, body!.factIds, byId, seriesById, input.focus),
      hypothesis: shown(hyp) ? text(hyp!) : null,
    });
  });

  const recClaims = claims.filter((c) => c.slot === "recommendation");
  slides.push({
    id: "recommendations",
    type: "recommendations",
    title: "Recomandări",
    items: recClaims.flatMap((c) => {
      if (!shown(c)) return [];
      const index = recClaims.indexOf(c);
      return [{ ...text(c), priority: narrative.recommendations[index]?.priority ?? "medium" }];
    }),
  });

  slides.push({
    id: "next",
    type: "next",
    title: "Pașii următori",
    questions: claims.filter((c) => c.slot === "question" && shown(c)).map(text),
    steps: nextSteps(sheet),
  });

  const notes = [...numbers.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([factId, n]) => {
      const f = byId.get(factId)!;
      return { n, factId, label: f.label, display: f.display, formula: f.formula, source: f.source };
    });
  slides.push({
    id: "sources",
    type: "sources",
    title: "Surse și metodă",
    notes,
    // Nobody has approved a deck the pipeline writes; the review step sets `approval`.
    aiNote: aiNoteText(input.model.label),
  });

  const deckTitle = slides[0]?.type === "title" ? slides[0].title.text : fallbackTitle;
  return { id: input.id, model: input.model.id, title: deckTitle, slides };
}

/** The model's chart if it exists, else the series of the first cited fact that has one. */
function chartFor(
  wanted: string | null,
  factIds: readonly string[],
  facts: ReadonlyMap<string, Fact>,
  series: ReadonlyMap<string, Series>,
  focus: Readonly<Record<string, string>>,
): ChartSpec | null {
  const cited = factIds.map((id) => facts.get(id)).filter((f): f is Fact => f !== undefined);
  const id = wanted && series.has(wanted) ? wanted : cited.find((f) => f.seriesId && series.has(f.seriesId))?.seriesId;
  if (!id) return null;
  const s = series.get(id)!;
  const onIt = cited.find((f) => f.seriesId === id && focus[f.id] !== undefined);
  const xs = new Set(s.points.map((p) => p.x));
  const highlight = onIt && xs.has(focus[onIt.id]!) ? focus[onIt.id]! : null;
  const kind: ChartSpec["kind"] = s.kind === "daily" ? "line" : id.startsWith("decomp.") ? "column" : "bar";
  return { kind, seriesId: id, title: s.label, highlight };
}

/** Dates and owners after the report: answers, the decision, the next report. */
function nextSteps(sheet: ClientSheet): string[] {
  const [y, m] = sheet.current.to.split("-").map(Number) as [number, number];
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const after = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 10);
  const nextMonth = roMonth(next);
  return [
    `Până pe 15 ${nextMonth} · Clientul: răspunsurile la întrebările de mai sus`,
    `16 ${nextMonth} · Agenția și clientul: decizia pentru recomandările cu prioritate mare`,
    `Începutul lunii ${roMonth(after)} · Agenția: raportul pentru ${nextMonth}, cu efectul măsurilor`,
  ];
}
