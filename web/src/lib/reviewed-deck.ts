// The deck after review: edited texts replace the model's, rejected claims leave, and a
// claim the person fixed until nothing blocks it comes back. The preview and the .pptx
// export both call this one function, so what the person sees is what the file holds.

import { aiNoteText, type Approval } from "../../../src/deck/approval";
import type { Brief, ChartSpec, Deck, DeckText, Fact, ModelRun, Series, Slide } from "../../../src/shared/contract";
import { inDeck, type LiveClaim } from "./review";

type SlideOf<T extends Slide["type"]> = Extract<Slide, { type: T }>;

export function reviewedDeck(run: ModelRun, live: readonly LiveClaim[], facts: readonly Fact[], series: readonly Series[], brief: Brief, approval?: Approval): Deck {
  const deck = run.deck;
  const original = new Map<string, DeckText>();
  const priorities = new Map<string, "high" | "medium" | "low">();
  for (const s of deck.slides) {
    const texts: Array<DeckText | null> = [];
    if (s.type === "title") texts.push(s.title);
    if (s.type === "summary") texts.push(...s.items);
    if (s.type === "insight") texts.push(s.title, s.body, s.hypothesis);
    if (s.type === "recommendations") {
      texts.push(...s.items);
      for (const it of s.items) if (it.claimId) priorities.set(it.claimId, it.priority);
    }
    if (s.type === "next") texts.push(...s.questions);
    for (const t of texts) if (t?.claimId) original.set(t.claimId, t);
  }
  const sources = deck.slides.find((s): s is SlideOf<"sources"> => s.type === "sources");
  const noteOf = new Map((sources?.notes ?? []).map((n) => [n.factId, n.n]));

  const footnotes = (c: LiveClaim): number[] => {
    const known = original.get(c.claim.id);
    if (known) return known.footnotes;
    const out: number[] = [];
    for (const id of c.claim.factIds) {
      const n = noteOf.get(id);
      if (n !== undefined && !out.includes(n)) out.push(n);
    }
    return out;
  };
  const text = (c: LiveClaim): DeckText => ({ text: c.text, claimId: c.claim.id, footnotes: footnotes(c) });
  const bySlot = (slot: LiveClaim["claim"]["slot"]) => live.filter((c) => c.claim.slot === slot);
  const ofType = <T extends Slide["type"]>(type: T) => deck.slides.find((s): s is SlideOf<T> => s.type === type);

  const slides: Slide[] = [];

  const titleSlide = ofType("title");
  const fallbackTitle = `Raport de marketing, ${brief.month}`;
  const titleClaim = bySlot("deck_title")[0];
  if (titleSlide) {
    const title = titleClaim && inDeck(titleClaim) ? text(titleClaim) : { text: fallbackTitle, claimId: null, footnotes: [] };
    slides.push({ ...titleSlide, title });
  }

  const summary = ofType("summary");
  if (summary) slides.push({ ...summary, items: bySlot("summary").filter(inDeck).map(text) });

  const kpis = ofType("kpis");
  if (kpis) slides.push(kpis);

  const seriesById = new Map(series.map((s) => [s.id, s]));
  const factById = new Map(facts.map((f) => [f.id, f]));
  run.narrative.insights.forEach((ins, i) => {
    const slideId = `insight-${i + 1}`;
    const inSlide = live.filter((c) => c.claim.slideId === slideId);
    const title = inSlide.find((c) => c.claim.slot === "insight_title");
    const body = inSlide.find((c) => c.claim.slot === "insight_text");
    const hyp = inSlide.find((c) => c.claim.slot === "hypothesis");
    if (!title || !body || !inDeck(title) || !inDeck(body)) return;
    const existing = deck.slides.find((s): s is SlideOf<"insight"> => s.type === "insight" && s.id === slideId);
    const hypothesis = hyp && inDeck(hyp) ? text(hyp) : null;
    if (existing) {
      slides.push({ ...existing, title: text(title), body: text(body), hypothesis });
      return;
    }
    // A slide the pipeline dropped (its claim was blocked) and the person fixed.
    slides.push({ id: slideId, type: "insight", title: text(title), body: text(body), hypothesis, chart: chartFor(ins.chartSeriesId, body.claim.factIds, factById, seriesById) });
  });

  const recs = ofType("recommendations");
  if (recs) {
    const all = bySlot("recommendation");
    slides.push({
      ...recs,
      items: all.filter(inDeck).map((c) => ({ ...text(c), priority: priorities.get(c.claim.id) ?? run.narrative.recommendations[all.indexOf(c)]?.priority ?? "medium" })),
    });
  }

  const next = ofType("next");
  if (next) slides.push({ ...next, questions: bySlot("question").filter(inDeck).map(text) });

  if (sources) slides.push({ ...sources, aiNote: aiNoteText(run.label, approval) });

  const first = slides[0];
  const title = first?.type === "title" ? first.title.text : deck.title;
  return { ...deck, title, slides, ...(approval ? { approval } : {}) };
}

function chartFor(wanted: string | null, factIds: readonly string[], facts: ReadonlyMap<string, Fact>, series: ReadonlyMap<string, Series>): ChartSpec | null {
  const cited = factIds.map((id) => facts.get(id)).filter((f): f is Fact => f !== undefined);
  const id = wanted && series.has(wanted) ? wanted : cited.find((f) => f.seriesId && series.has(f.seriesId))?.seriesId;
  if (!id) return null;
  const s = series.get(id)!;
  const kind: ChartSpec["kind"] = s.kind === "daily" ? "line" : id.startsWith("decomp.") ? "column" : "bar";
  return { kind, seriesId: id, title: s.label, highlight: null };
}
