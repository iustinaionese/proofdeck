// Slide layout: one contract `Slide` → a display list in inches (design.md, section 4).
// 13.333 x 7.5 in, 0.6 in margins, Arial; action titles 28 pt on two lines at most; body
// 14 pt or more; KPI figures 40 pt; every slide ends in the provenance strip.

import type { ClaimStatus, Deck, DeckText, Fact, KpiTile, Series, Slide } from "../../shared/contract.js";
import { stripStatusLabel } from "../approval.js";
import { checkMark, colors, deckGrid, deckStation, deckStroke, deckType, statusRank } from "../theme.js";
import type { TypeStep } from "../theme.js";
import { layoutChart, monthNames } from "./chart.js";
import type { MonthNames } from "./chart.js";
import type { DeckElement, Run, SlideLayout, TextElement } from "./elements.js";
import { capitalize, countNoun, dateRange, refLabel, refList } from "./format.js";
import { ellipsize, runLines, textWidth, wrap } from "./text.js";

type SlideOf<T extends Slide["type"]> = Extract<Slide, { type: T }>;
type SourceNote = SlideOf<"sources">["notes"][number];

// ---------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------

const M = deckGrid.margin;
const RIGHT = deckGrid.width - M;
const CW = RIGHT - M;
const COL = (CW - (deckGrid.columns - 1) * deckGrid.gutter) / deckGrid.columns;
const TITLE_Y = M;
const BODY_TOP = 1.85;
const BODY_BOTTOM = 6.42;
const STRIP_RULE = 6.6;
const STRIP_Y = 6.68;

/** Columns `start` .. `start + span - 1` of the 12-column grid. */
function cols(start: number, span: number): { x: number; w: number } {
  return { x: M + start * (COL + deckGrid.gutter), w: span * COL + (span - 1) * deckGrid.gutter };
}

const T = deckType;
const pt = (n: number) => n / 72;

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export interface DeckContext {
  deck: Deck;
  series: readonly Series[];
  facts: readonly Fact[];
  /** 1-based position of the slide in `expandSlides(deck)`, for the page number. */
  index?: number;
  total?: number;
}

interface Ctx extends DeckContext {
  notes: Map<number, SourceNote>;
  factById: Map<string, Fact>;
  months: MonthNames;
  warnings: string[];
}

function makeCtx(c: DeckContext): Ctx {
  const notes = new Map<number, SourceNote>();
  for (const s of c.deck.slides) if (s.type === "sources") for (const n of s.notes) notes.set(n.n, n);
  return { ...c, notes, factById: new Map(c.facts.map((f) => [f.id, f])), months: monthNames(c.series), warnings: [] };
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function textEl(x: number, y: number, w: number, runs: Run[], step: TypeStep, opts: Partial<TextElement> = {}, bold = false): TextElement {
  const lines = runLines(runs, step.size, w, opts.bold ?? bold);
  return {
    kind: "text",
    x,
    y,
    w,
    h: lines * pt(step.line),
    runs,
    size: step.size,
    lineHeight: step.line,
    color: colors.ink,
    align: "left",
    valign: "top",
    ...opts,
  };
}

function lines(el: TextElement): number {
  return Math.round((el.h * 72) / el.lineHeight);
}

function rule(x1: number, y: number, x2: number, color: string = colors.rule): DeckElement {
  return { kind: "line", x1, y1: y, x2, y2: y, color, width: deckStroke.hairline };
}

// Numbers in narrative text: bold when they are a cited fact, with the fact's reference.

const MONTH_WORDS =
  "ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie|ian\\.|feb\\.|mar\\.|apr\\.|iun\\.|iul\\.|aug\\.|sept\\.|oct\\.|nov\\.|dec\\.";
const DATE_AFTER = new RegExp(`^(?:\\s*[–-]\\s*\\d{1,2})?\\s+(?:${MONTH_WORDS})`, "i");
const UNIT_AFTER = /^(?:\s?%|\s?pp\b|x(?![\p{L}\d])|\s?RON\b|\s?lei\b)/u;
const NUMBER = /(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?/g;
const NBSP = String.fromCharCode(0xa0);

interface CitedNumber {
  ref: string;
  values: number[];
}

function parseRo(raw: string): number | null {
  const m = /([+−-]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?/.exec(raw);
  if (!m) return null;
  const v = Number(`${(m[2] ?? "0").replace(/\./g, "")}.${m[3] ?? "0"}`);
  return m[1] === "-" || m[1] === "−" ? -v : v;
}

function citedNumbers(footnotes: readonly number[], ctx: Ctx): CitedNumber[] {
  return footnotes.map((n) => {
    const note = ctx.notes.get(n);
    const fact = note ? ctx.factById.get(note.factId) : undefined;
    const values: number[] = [];
    if (fact) values.push(fact.value);
    const shown = parseRo(note?.display ?? fact?.display ?? "");
    if (shown !== null) values.push(shown);
    return { ref: refLabel(n), values };
  });
}

/** Splits text into runs; numbers that match a cited fact are bold and carry its reference. */
function narrativeRuns(text: string, footnotes: readonly number[], ctx: Ctx, base: Partial<Run> = {}): Run[] {
  const cited = citedNumbers(footnotes, ctx);
  const runs: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(NUMBER)) {
    const i = m.index ?? 0;
    const prev = text[i - 1] ?? "";
    if (/[\p{L}\d_]/u.test(prev)) continue; // part of a name such as "BF26"
    let start = i;
    let sign = 1;
    if ((prev === "+" || prev === "−" || prev === "-") && /^$|[\s(„]/.test(text[i - 2] ?? "")) {
      start = i - 1;
      sign = prev === "+" ? 1 : -1;
    }
    const intPart = (m[1] ?? "").replace(/\./g, "");
    const frac = (m[2] ?? "").slice(1);
    const value = sign * Number(`${intPart}.${frac || "0"}`);
    const rest = text.slice(i + m[0].length);
    const unit = UNIT_AFTER.exec(rest);
    const end = i + m[0].length + (unit ? unit[0].length : 0);
    const plainInt = !m[0].includes(".") && !m[2] && !unit && start === i;
    const notAFact = plainInt && ((value <= 31 && DATE_AFTER.test(rest)) || (value >= 1900 && value <= 2100) || value <= 10);
    const tol = 0.5 * 10 ** -frac.length + 1e-9;
    const match = notAFact ? undefined : cited.find((c) => c.values.some((v) => Math.abs(Math.abs(v) - Math.abs(value)) <= tol));
    // A no-break space keeps "65.576 RON" on one line, fact or not.
    const token = text.slice(start, end);
    const kept = token.replace(/ /g, NBSP);
    if (!match && kept === token) continue;
    if (start > last) runs.push({ ...base, text: text.slice(last, start) });
    runs.push(match ? { ...base, text: kept, bold: true, factRefs: [match.ref] } : { ...base, text: kept });
    last = end;
  }
  if (last < text.length) runs.push({ ...base, text: text.slice(last) });
  return runs.length > 0 ? runs : [{ ...base, text }];
}

function allRefs(footnotes: readonly number[]): string[] {
  return [...new Set(footnotes)].sort((a, b) => a - b).map(refLabel);
}

// ---------------------------------------------------------------------------
// Shared pieces: title, provenance strip, glyphs
// ---------------------------------------------------------------------------

/** The action title: 28 pt bold on at most two lines; shrinks (with a warning) only if it must. */
function titleBlock(text: string, footnotes: readonly number[], ctx: Ctx, slideId: string): { el: TextElement; bottom: number } {
  const runs = narrativeRuns(text, footnotes, ctx);
  const steps: TypeStep[] = [T.title, { size: 26, line: 31 }, { size: 24, line: 29 }];
  for (const step of steps) {
    const el = textEl(M, TITLE_Y, CW, runs, step, { bold: true, role: "title" }, true);
    if (lines(el) <= 2) {
      if (step !== T.title) ctx.warnings.push(`${slideId}: title set at ${step.size} pt to fit two lines`);
      return { el, bottom: el.y + el.h };
    }
  }
  const el = textEl(M, TITLE_Y, CW, runs, steps[2] ?? T.title, { bold: true, role: "title" }, true);
  ctx.warnings.push(`${slideId}: title needs ${lines(el)} lines even at 24 pt; shorten it`);
  return { el, bottom: el.y + el.h };
}

/** The verified disc with its check, as native shapes. */
function verifiedDisc(x: number, y: number, d: number): DeckElement[] {
  return [
    { kind: "ellipse", x, y, w: d, h: d, fill: colors.verified },
    {
      kind: "path",
      x,
      y,
      w: d,
      h: d,
      points: checkMark.map(([px, py]) => [px * d, py * d] as const),
      closed: false,
      stroke: colors.surface,
      strokeWidth: Math.max(0.75, d * 10),
    },
  ];
}

function slideFootnotes(slide: Slide, ctx: Ctx): number[] {
  const out: number[] = [];
  const add = (t: { footnotes: readonly number[] } | null) => {
    if (t) out.push(...t.footnotes);
  };
  switch (slide.type) {
    case "title":
      add(slide.title);
      break;
    case "summary":
      slide.items.forEach(add);
      summaryTiles(ctx).forEach(add);
      break;
    case "kpis":
      slide.tiles.forEach(add);
      break;
    case "insight":
      add(slide.title);
      add(slide.body);
      add(slide.hypothesis);
      break;
    case "recommendations":
      slide.items.forEach(add);
      break;
    case "next":
      slide.questions.forEach(add);
      break;
    case "sources":
      out.push(...slide.notes.map((n) => n.n));
      break;
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/** Systems a source string names, e.g. "export Google Ads și Meta Ads (zi × campanie)…" → Google Ads, Meta Ads. */
const KNOWN_SYSTEMS: ReadonlyArray<readonly [string, RegExp]> = [
  ["GA4", /\bGA4\b/i],
  ["Google Ads", /\bgoogle ads\b/i],
  ["Meta Ads", /\bmeta ads\b|\bmeta\b(?![_\w])/i],
  ["BigQuery", /\bbigquery\b/i],
  ["Search Console", /\bsearch console\b/i],
];

function sourceSystems(source: string): string[] {
  const known = KNOWN_SYSTEMS.filter(([, re]) => re.test(source)).map(([name]) => name);
  if (known.length > 0) return known;
  // An unknown system counts only when the source reads as an export ("export Shopify, …").
  const lead = source.split(/[(,;]/)[0] ?? "";
  return /^export\s+\S/i.test(lead.trim()) ? [lead.trim().replace(/^export\s+/i, "")] : [];
}

function joinRo(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} și ${items[items.length - 1]}`;
}

function systemsOf(facts: readonly Fact[]): string[] {
  const order = KNOWN_SYSTEMS.map(([name]) => name);
  // Definitions and thresholds (0 rows) come from no export.
  const found = [...new Set(facts.filter((f) => f.rows > 0).flatMap((f) => sourceSystems(f.source)))];
  return found.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
}

/**
 * Left part of the strip, in plain words: "Export GA4 și Google Ads, 1 oct.–30 nov. 2026,
 * 1.464 de rânduri". The rows are the largest source table behind the slide's numbers.
 */
function sourceLine(footnotes: readonly number[], ctx: Ctx): string {
  const facts = footnotes
    .map((n) => ctx.notes.get(n))
    .map((note) => (note ? ctx.factById.get(note.factId) : undefined))
    .filter((f): f is Fact => f !== undefined);
  const pool = facts.length > 0 ? facts : ctx.facts;
  const parts: string[] = [];
  const systems = systemsOf(pool);
  if (systems.length > 0) parts.push(`Export ${joinRo(systems)}`);
  const { currentRange: cur, previousRange: prev } = ctx.months;
  const spansTwoMonths = pool.some((f) => f.period === "previous" || f.period === "change") || facts.length === 0;
  if (cur) parts.push(spansTwoMonths && prev ? dateRange(prev[0], cur[1]) : dateRange(cur[0], cur[1]));
  const rows = Math.max(0, ...facts.map((f) => f.rows));
  if (rows > 0) parts.push(countNoun(rows, "rând", "rânduri"));
  return parts.length > 0 ? parts.join(", ") : "Fără cifre calculate pe acest slide";
}

/** Hairline, then source in plain words · fact references · the approval state and the page. */
function strip(slide: Slide, ctx: Ctx): DeckElement[] {
  const S = T.strip;
  const footnotes = slideFootnotes(slide, ctx);
  const els: DeckElement[] = [rule(M, STRIP_RULE, RIGHT)];
  const leftW = 6.1;
  els.push(textEl(M, STRIP_Y, leftW, [{ text: ellipsize(sourceLine(footnotes, ctx), S.size, leftW) }], S, { color: colors.ink3, role: "strip-source" }));
  const refs = refList(footnotes);
  if (refs) {
    els.push(
      textEl(M + leftW + 0.2, STRIP_Y, 3.4, [{ text: ellipsize(refs, S.size, 3.4) }], S, {
        color: colors.ink3,
        align: "center",
        role: "strip-refs",
      }),
    );
  }
  const page = ctx.index && ctx.total ? `${ctx.index}/${ctx.total}` : "";
  const pageW = page ? textWidth(page, S.size) + 0.02 : 0;
  if (page) els.push(textEl(RIGHT - pageW, STRIP_Y, pageW, [{ text: page }], S, { color: colors.ink3, align: "right", role: "strip-page" }));
  const label = stripStatusLabel(ctx.deck);
  const labelW = textWidth(label, S.size) + 0.02;
  const labelX = RIGHT - pageW - (page ? 0.22 : 0) - labelW;
  els.push(textEl(labelX, STRIP_Y, labelW, [{ text: label }], S, { color: colors.ink3, align: "right", role: "strip-status" }));
  const d = 0.12;
  els.push(...verifiedDisc(labelX - d - 0.06, STRIP_Y + (pt(S.line) - d) / 2, d));
  return els;
}

/** ▲ / ▼ as native triangles, or a short bar for "flat"; always in ink. */
function deltaGlyph(tone: KpiTile["tone"], x: number, y: number): DeckElement {
  const w = 0.15;
  const h = 0.13;
  if (tone === "flat") return { kind: "rect", x, y: y + h / 2 - 0.02, w, h: 0.04, fill: colors.ink };
  const points: ReadonlyArray<readonly [number, number]> =
    tone === "up"
      ? [
          [0, h],
          [w / 2, 0],
          [w, h],
        ]
      : [
          [0, 0],
          [w, 0],
          [w / 2, h],
        ];
  return { kind: "path", x, y, w, h, points, closed: true, fill: colors.ink };
}

function splitUnit(display: string): { figure: string; unit: string } {
  const m = /^(.*\S)(\s+RON)$/.exec(display);
  return m ? { figure: m[1] ?? display, unit: m[2] ?? "" } : { figure: display, unit: "" };
}

/** A KPI: label, the figure at 40 pt, the delta with its triangle. Returns its height. */
function kpiTile(tile: KpiTile, x: number, y: number, w: number, ctx: Ctx, els: DeckElement[]): number {
  const L = T.bodyMin;
  const wrapped = wrap(tile.label, L.size, w);
  const labelLines = wrapped.slice(0, 2);
  if (wrapped.length > 2) labelLines[1] = ellipsize(`${labelLines[1] ?? ""} ${wrapped.slice(2).join(" ")}`, L.size, w);
  const labelEl = textEl(x, y, w, [{ text: labelLines.join(" ") }], L, { color: colors.ink3, role: "kpi-label" });
  labelEl.h = labelLines.length * pt(L.line);
  els.push(labelEl);
  const { figure, unit } = splitUnit(tile.value);
  const sizes: Array<[TypeStep, number]> = [
    [T.kpi, T.kpiUnit.size],
    [{ size: 34, line: 38 }, 19],
    [{ size: 28, line: 32 }, 16],
  ];
  let chosen: [TypeStep, number] = sizes[sizes.length - 1] ?? [T.kpi, T.kpiUnit.size];
  for (const s of sizes) {
    if (textWidth(figure, s[0].size, true) + textWidth(unit, s[1], true) <= w) {
      chosen = s;
      break;
    }
  }
  const [vStep, unitSize] = chosen;
  const vy = y + labelEl.h + 0.04;
  const refs = allRefs(tile.footnotes);
  const runs: Run[] = [{ text: figure, factRefs: refs.length > 0 ? refs : undefined }];
  if (unit) runs.push({ text: unit, size: unitSize });
  els.push({ ...textEl(x, vy, w, runs, vStep, { bold: true, role: "kpi-value" }, true), h: pt(vStep.line) });
  const dy = vy + pt(vStep.line) + 0.04;
  els.push(deltaGlyph(tile.tone, x, dy + (pt(L.line) - 0.13) / 2));
  const deltaEl = textEl(x + 0.24, dy, w - 0.24, [{ text: tile.delta }], L, { color: colors.ink, role: "kpi-delta" });
  els.push(deltaEl);
  if (vStep !== T.kpi) ctx.warnings.push(`KPI "${tile.label}": figure set at ${vStep.size} pt to fit`);
  return labelEl.h + 0.04 + pt(vStep.line) + 0.04 + deltaEl.h;
}

function summaryTiles(ctx: Ctx): KpiTile[] {
  const kpis = ctx.deck.slides.find((s): s is SlideOf<"kpis"> => s.type === "kpis");
  return kpis ? kpis.tiles.slice(0, 3) : [];
}

// ---------------------------------------------------------------------------
// Slide types
// ---------------------------------------------------------------------------

const PIPELINE = ["Date", "Calcule", "AI", "Verificări", "Om", "Prezentare"] as const;

function systemsCaption(ctx: Ctx): string {
  const systems = systemsOf(ctx.facts);
  return systems.length > 0 ? `exporturi ${joinRo(systems)}` : "exporturile clientului";
}

function layoutTitle(slide: SlideOf<"title">, ctx: Ctx): DeckElement[] {
  const els: DeckElement[] = [];
  els.push(textEl(M, TITLE_Y, CW, [{ text: slide.subtitle }], { size: 16, line: 22 }, { color: colors.ink2, bold: true, role: "subtitle" }, true));
  const runs = narrativeRuns(slide.title.text, slide.title.footnotes, ctx);
  const titleW = 11.4;
  let title = textEl(M, 1.5, titleW, runs, T.hero, { bold: true, role: "title" }, true);
  for (const step of [{ size: 32, line: 38 }, T.title]) {
    if (lines(title) <= 3) break;
    title = textEl(M, 1.5, titleW, runs, step, { bold: true, role: "title" }, true);
  }
  if (lines(title) > 3) ctx.warnings.push(`${slide.id}: deck title needs ${lines(title)} lines`);
  els.push(title);
  els.push(textEl(M, title.y + title.h + 0.3, titleW, [{ text: slide.meta }], { size: 16, line: 22 }, { color: colors.ink2, role: "meta" }));

  // The station line: the route every number took, the deck's only graphic.
  const lineY = 5.05;
  const x0 = M + deckStation.done / 2;
  const x1 = RIGHT - deckStation.halo / 2;
  const gap = (x1 - x0) / (PIPELINE.length - 1);
  els.push({ kind: "line", x1: x0, y1: lineY, x2: x1, y2: lineY, color: colors.ink, width: deckStation.line });
  const captions = [systemsCaption(ctx), "codul calculează", "AI-ul explică", "verificările păzesc", "omul aprobă", "acest raport"];
  // Labels sit centred under their station; the first and last align to the margins and
  // give way to their neighbours, so no two labels ever touch.
  const n = PIPELINE.length;
  const maxW = Math.min(2.0, gap - 0.2);
  const natural = PIPELINE.map((name, i) =>
    Math.max(textWidth(name, T.bodyMin.size, true), ...wrap(captions[i] ?? "", T.label.size, maxW).map((l) => textWidth(l, T.label.size))) + 0.04,
  );
  const boxes = PIPELINE.map((_, i) => {
    const w = natural[i] ?? maxW;
    if (i === 0) return { x: M, w };
    if (i === n - 1) return { x: RIGHT - w, w };
    return { x: x0 + i * gap - w / 2, w };
  });
  const [first, second] = [boxes[0], boxes[1]];
  if (first && second && first.x + first.w > second.x - 0.15) first.w = second.x - 0.15 - first.x;
  const [beforeLast, lastBox] = [boxes[n - 2], boxes[n - 1]];
  if (beforeLast && lastBox && lastBox.x < beforeLast.x + beforeLast.w + 0.15) {
    lastBox.x = beforeLast.x + beforeLast.w + 0.15;
    lastBox.w = RIGHT - lastBox.x;
  }
  PIPELINE.forEach((name, i) => {
    const cx = x0 + i * gap;
    const last = i === PIPELINE.length - 1;
    if (last) {
      const hd = deckStation.halo;
      els.push({ kind: "ellipse", x: cx - hd / 2, y: lineY - hd / 2, w: hd, h: hd, fill: colors.sunk });
      const d = deckStation.current;
      els.push({ kind: "ellipse", x: cx - d / 2, y: lineY - d / 2, w: d, h: d, fill: colors.surface, stroke: colors.ink, strokeWidth: deckStation.ring });
    } else {
      const d = deckStation.done;
      els.push({ kind: "ellipse", x: cx - d / 2, y: lineY - d / 2, w: d, h: d, fill: colors.ink });
    }
    const box = boxes[i] ?? { x: cx - maxW / 2, w: maxW };
    const align = i === 0 ? "left" : last ? "right" : "center";
    const [lx, w] = [box.x, box.w];
    els.push(textEl(lx, lineY + 0.3, w, [{ text: name }], T.bodyMin, { bold: true, align, role: "station-name" }, true));
    const cap = textEl(lx, lineY + 0.3 + pt(T.bodyMin.line), w, [{ text: captions[i] ?? "" }], T.label, { color: colors.ink3, align, role: "station-caption" });
    els.push(cap);
  });
  return els;
}

function layoutSummary(slide: SlideOf<"summary">, ctx: Ctx): DeckElement[] {
  const els: DeckElement[] = [];
  const t = titleBlock(slide.title, [], ctx, slide.id);
  els.push(t.el);
  const tiles = summaryTiles(ctx);
  const left = tiles.length > 0 ? cols(0, 8) : cols(0, 12);
  const avail = BODY_BOTTOM - BODY_TOP;
  const numW = 0.5;
  const steps: TypeStep[] = [T.claim, T.body, T.bodyMin];
  let items: TextElement[] = [];
  for (const step of steps) {
    items = slide.items.map((it) =>
      textEl(left.x + numW, 0, left.w - numW, narrativeRuns(it.text, it.footnotes, ctx), step, { role: "summary-item" }),
    );
    const total = items.reduce((s, el) => s + 0.16 + el.h + 0.26, 0);
    if (total <= avail || step === T.bodyMin) {
      if (total > avail) ctx.warnings.push(`${slide.id}: takeaways overflow by ${(total - avail).toFixed(2)} in`);
      break;
    }
  }
  let y = BODY_TOP;
  items.forEach((el, i) => {
    els.push(rule(left.x, y, left.x + left.w));
    els.push(textEl(left.x, y + 0.14, numW, [{ text: String(i + 1) }], { size: 20, line: 24 }, { bold: true, role: "summary-number" }, true));
    el.y = y + 0.16;
    els.push(el);
    y = el.y + el.h + 0.26;
  });
  if (tiles.length > 0) {
    const right = cols(8, 4);
    const cellH = avail / tiles.length;
    tiles.forEach((tile, i) => {
      const top = BODY_TOP + i * cellH;
      els.push(rule(right.x, top, right.x + right.w));
      kpiTile(tile, right.x, top + 0.14, right.w, ctx, els);
    });
  }
  return els;
}

function layoutKpis(slide: SlideOf<"kpis">, ctx: Ctx): DeckElement[] {
  const els: DeckElement[] = [titleBlock(slide.title, [], ctx, slide.id).el];
  const n = slide.tiles.length;
  if (n === 0) return els;
  // One row up to four tiles, unless a figure would drop below 40 pt; then 2 x 2. Five or six: 3 x 2.
  const fits40 = (cols: number) =>
    slide.tiles.every((t) => {
      const { figure, unit } = splitUnit(t.value);
      return textWidth(figure, T.kpi.size, true) + textWidth(unit, T.kpiUnit.size, true) <= CW / cols - 0.5;
    });
  const ncols = n <= 3 ? n : n === 4 ? (fits40(4) ? 4 : 2) : 3;
  const nrows = Math.ceil(n / ncols);
  const cellW = CW / ncols;
  const cellH = Math.min(2.15, (BODY_BOTTOM - BODY_TOP) / nrows);
  els.push(rule(M, BODY_TOP, RIGHT));
  for (let r = 1; r < nrows; r++) els.push(rule(M, BODY_TOP + r * cellH, RIGHT));
  for (let c = 1; c < ncols; c++) {
    const x = M + c * cellW;
    els.push({ kind: "line", x1: x, y1: BODY_TOP, x2: x, y2: BODY_TOP + nrows * cellH, color: colors.rule, width: deckStroke.hairline });
  }
  slide.tiles.forEach((tile, i) => {
    const r = Math.floor(i / ncols);
    const c = i % ncols;
    const pad = c > 0 ? 0.25 : 0;
    const h = kpiTile(tile, M + c * cellW + pad, BODY_TOP + r * cellH + 0.22, cellW - pad - 0.25, ctx, els);
    if (h > cellH - 0.3) ctx.warnings.push(`${slide.id}: KPI "${tile.label}" is taller than its cell`);
  });
  return els;
}

function hypothesisBlock(h: DeckText, x: number, y: number, w: number, step: TypeStep, ctx: Ctx, els: DeckElement[]): number {
  const d = 0.17;
  els.push({ kind: "ellipse", x, y: y + (pt(T.label.line) - d) / 2, w: d, h: d, fill: colors.surface, stroke: colors.toCheckRing, strokeWidth: 1.75 });
  els.push(textEl(x + d + 0.1, y, w - d - 0.1, [{ text: "Ipoteză de verificat" }], T.label, { bold: true, color: colors.toCheckText, role: "hypothesis-label" }, true));
  const body = textEl(x, y + pt(T.label.line) + 0.08, w, narrativeRuns(h.text, h.footnotes, ctx, { highlight: colors.toCheckTint }), step, {
    role: "hypothesis",
  });
  els.push(body);
  return pt(T.label.line) + 0.08 + body.h;
}

// Chart and text columns, widest chart first. A long text gets a wider column before
// the type drops below the design's floor: 14 pt stays the smallest body size.
const INSIGHT_SPLITS: readonly [number, number][] = [
  [8, 4],
  [7, 5],
  [6, 6],
];

function layoutInsight(slide: SlideOf<"insight">, ctx: Ctx): DeckElement[] {
  const els: DeckElement[] = [titleBlock(slide.title.text, slide.title.footnotes, ctx, slide.id).el];
  const avail = BODY_BOTTOM - BODY_TOP;
  const bodySteps: TypeStep[] = slide.chart ? [T.body, { size: 15, line: 21 }, T.bodyMin] : [T.claim, T.body, T.bodyMin];
  const splits = slide.chart ? INSIGHT_SPLITS : INSIGHT_SPLITS.slice(0, 1);
  let last: { elements: DeckElement[]; warnings: string[] } | null = null;
  for (const [mainCols, sideCols] of splits) {
    const main = cols(0, mainCols);
    const side = cols(mainCols, sideCols);
    // Without a chart, the body takes the main columns and the hypothesis the side ones.
    const bodyBox = slide.chart ? side : main;
    for (const step of bodySteps) {
      const trial: DeckElement[] = [];
      const warnings: string[] = [];
      if (slide.chart) {
        const chart = layoutChart(slide.chart, ctx.series, { x: main.x, y: BODY_TOP, w: main.w, h: avail }, ctx.months);
        trial.push(...chart.elements);
        warnings.push(...chart.warnings.map((w) => `${slide.id}: ${w}`));
      }
      const body = textEl(bodyBox.x, BODY_TOP, bodyBox.w, narrativeRuns(slide.body.text, slide.body.footnotes, ctx), step, { role: "body" });
      trial.push(body);
      let used = body.h;
      if (slide.hypothesis) {
        const hy = slide.chart ? BODY_TOP + body.h + 0.35 : BODY_TOP;
        const hStep = step.size > T.body.size ? T.body : step;
        const hh = hypothesisBlock(slide.hypothesis, side.x, hy, side.w, hStep, ctx, trial);
        used = slide.chart ? used + 0.35 + hh : Math.max(used, hh);
      }
      if (used > avail) warnings.push(`${slide.id}: text overflows by ${(used - avail).toFixed(2)} in`);
      last = { elements: trial, warnings };
      if (used <= avail) {
        els.push(...trial);
        ctx.warnings.push(...warnings);
        return els;
      }
    }
  }
  if (last) {
    els.push(...last.elements);
    ctx.warnings.push(...last.warnings);
  }
  return els;
}

const PRIORITY: Record<"high" | "medium" | "low", string> = { high: "Prioritate mare", medium: "Prioritate medie", low: "Prioritate mică" };

function layoutRecommendations(slide: SlideOf<"recommendations">, ctx: Ctx): DeckElement[] {
  const els: DeckElement[] = [titleBlock(slide.title, [], ctx, slide.id).el];
  const avail = BODY_BOTTOM - BODY_TOP;
  const numW = 0.55;
  const metaX = cols(9, 3).x;
  const textX = M + numW;
  const textW = metaX - 0.35 - textX;
  const metaW = RIGHT - metaX;
  // Smaller type first, then tighter rows; 14 pt stays the floor.
  const attempts: { step: TypeStep; padTop: number; padBottom: number }[] = [
    { step: T.body, padTop: 0.16, padBottom: 0.24 },
    { step: { size: 15, line: 21 }, padTop: 0.16, padBottom: 0.24 },
    { step: T.bodyMin, padTop: 0.16, padBottom: 0.24 },
    { step: T.bodyMin, padTop: 0.1, padBottom: 0.12 },
  ];
  for (const [n, { step, padTop, padBottom }] of attempts.entries()) {
    const rows: DeckElement[] = [];
    let y = BODY_TOP;
    slide.items.forEach((item, i) => {
      rows.push(rule(M, y, RIGHT));
      rows.push(textEl(M, y + padTop - 0.02, numW, [{ text: String(i + 1) }], { size: 20, line: 24 }, { bold: true, role: "rec-number" }, true));
      const body = textEl(textX, y + padTop, textW, narrativeRuns(item.text, item.footnotes, ctx), step, { role: "rec-text" });
      rows.push(body);
      const prio = textEl(metaX, y + padTop, metaW, [{ text: PRIORITY[item.priority] }], T.bodyMin, { bold: true, role: "rec-priority" }, true);
      rows.push(prio);
      let metaH = prio.h;
      const refs = refList(item.footnotes);
      if (refs) {
        const r = textEl(metaX, prio.y + prio.h + 0.02, metaW, [{ text: `Cifre: ${refs}` }], T.label, {
          color: colors.ink3,
          role: "rec-refs",
        });
        rows.push(r);
        metaH += 0.02 + r.h;
      }
      y += padTop + Math.max(body.h, metaH) + padBottom;
    });
    if (y - BODY_TOP <= avail || n === attempts.length - 1) {
      if (y - BODY_TOP > avail) ctx.warnings.push(`${slide.id}: recommendations overflow by ${(y - BODY_TOP - avail).toFixed(2)} in`);
      els.push(...rows);
      break;
    }
  }
  return els;
}

function layoutNext(slide: SlideOf<"next">, ctx: Ctx): DeckElement[] {
  const els: DeckElement[] = [titleBlock(slide.title, [], ctx, slide.id).el];
  const n = slide.steps.length;

  // The steps: a station line of dates, actions and owners, anchored to the bottom.
  const spacing = n > 0 ? CW / n : CW;
  const labelW = spacing - 0.3;
  const parsed = slide.steps.map((s) => {
    const parts = s.split(" · ").map((p) => p.trim());
    if (parts.length >= 3) return { date: parts[0] ?? "", action: parts.slice(1, -1).join(" · "), owner: parts[parts.length - 1] ?? "" };
    if (parts.length === 2) return { date: parts[0] ?? "", action: parts[1] ?? "", owner: "" };
    return { date: "", action: s, owner: "" };
  });
  const labelH = Math.max(
    0,
    ...parsed.map(
      (p) =>
        (p.date ? pt(T.bodyMin.line) : 0) +
        wrap(p.action, T.bodyMin.size, labelW).length * pt(T.bodyMin.line) +
        (p.owner ? 0.04 + wrap(p.owner, T.label.size, labelW).length * pt(T.label.line) : 0),
    ),
  );
  const headH = pt(T.bodyMin.line) + 0.1;
  const blockH = headH + 0.5 + labelH;
  const stepsTop = BODY_BOTTOM - blockH;

  // The questions for the client, above it.
  const qBox = cols(0, 9);
  const qBottom = stepsTop - 0.3;
  els.push(textEl(M, BODY_TOP, qBox.w, [{ text: "Întrebări pentru client" }], T.bodyMin, { bold: true, color: colors.ink3, role: "next-head" }, true));
  const qTop = BODY_TOP + headH;
  for (const step of [T.body, { size: 15, line: 21 }, T.bodyMin] as TypeStep[]) {
    const qs: DeckElement[] = [];
    let y = qTop;
    slide.questions.forEach((q, i) => {
      qs.push(textEl(M, y, 0.4, [{ text: `${i + 1}.` }], step, { bold: true, role: "question-number" }, true));
      const el = textEl(M + 0.4, y, qBox.w - 0.4, narrativeRuns(q.text, q.footnotes, ctx), step, { role: "question" });
      qs.push(el);
      y += el.h + 0.14;
    });
    if (y <= qBottom || step.size === T.bodyMin.size) {
      if (y > qBottom) ctx.warnings.push(`${slide.id}: questions run into the steps by ${(y - qBottom).toFixed(2)} in`);
      els.push(...qs);
      break;
    }
  }
  if (n === 0) return els;

  els.push(textEl(M, stepsTop, CW, [{ text: "Calendar și responsabili" }], T.bodyMin, { bold: true, color: colors.ink3, role: "next-head" }, true));
  const lineY = stepsTop + headH + 0.22;
  const r0 = deckStation.halo / 2;
  const xs = parsed.map((_, i) => M + r0 + i * spacing);
  const firstX = xs[0] ?? M;
  const lastX = xs[xs.length - 1] ?? RIGHT;
  // Nothing is reached yet: the first step is the current station, the route beyond it is dashed.
  if (n > 1) els.push({ kind: "line", x1: firstX, y1: lineY, x2: lastX, y2: lineY, color: colors.ink, width: deckStation.lineUnreached, dash: true });
  parsed.forEach((p, i) => {
    const cx = xs[i] ?? M;
    if (i === 0) {
      const hd = deckStation.halo;
      els.push({ kind: "ellipse", x: cx - hd / 2, y: lineY - hd / 2, w: hd, h: hd, fill: colors.sunk });
      const d = deckStation.current;
      els.push({ kind: "ellipse", x: cx - d / 2, y: lineY - d / 2, w: d, h: d, fill: colors.surface, stroke: colors.ink, strokeWidth: deckStation.ring });
    } else {
      const d = deckStation.pending;
      els.push({ kind: "ellipse", x: cx - d / 2, y: lineY - d / 2, w: d, h: d, fill: colors.surface, stroke: colors.ink, strokeWidth: 1.75 });
    }
    let y = lineY + 0.28;
    const x = cx - r0;
    if (p.date) {
      els.push(textEl(x, y, labelW, [{ text: p.date }], T.bodyMin, { bold: true, role: "step-date" }, true));
      y += pt(T.bodyMin.line);
    }
    const action = textEl(x, y, labelW, [{ text: p.action }], T.bodyMin, { role: "step-action" });
    els.push(action);
    y += action.h + 0.04;
    if (p.owner) els.push(textEl(x, y, labelW, [{ text: p.owner }], T.label, { color: colors.ink3, role: "step-owner" }));
  });
  return els;
}

// Sources and method: a table of fact references, paginated by `expandSlides`.

/** Reference table: 12 pt, below the 14 pt body floor, so the appendix stays short. */
const SRC: TypeStep = { size: T.label.size, line: 15 };
const SRC_COLS = (() => {
  const ref = { x: M, w: 0.5 };
  const fact = { x: M + 0.65, w: 3.4 };
  const formula = { x: fact.x + fact.w + 0.2, w: 3.75 };
  const source = { x: formula.x + formula.w + 0.2, w: 0 };
  source.w = RIGHT - source.x;
  return { ref, fact, formula, source };
})();

function sourceText(note: SourceNote, facts: ReadonlyMap<string, Fact>): string {
  const fact = facts.get(note.factId);
  if (fact && !/rând/.test(note.source)) return `${note.source}; ${countNoun(fact.rows, "rând", "rânduri")}`;
  return note.source;
}

function noteRow(note: SourceNote, facts: ReadonlyMap<string, Fact>, y: number): { els: TextElement[]; h: number } {
  const ref = textEl(SRC_COLS.ref.x, y, SRC_COLS.ref.w, [{ text: refLabel(note.n) }], SRC, { bold: true, role: "src-ref" }, true);
  const fact = textEl(SRC_COLS.fact.x, y, SRC_COLS.fact.w, [{ text: `${note.label}: ` }, { text: note.display.replace(/ /g, NBSP), bold: true }], SRC, { role: "src-fact" });
  const formula = textEl(SRC_COLS.formula.x, y, SRC_COLS.formula.w, [{ text: note.formula }], SRC, { color: colors.ink2, role: "src-formula" });
  const source = textEl(SRC_COLS.source.x, y, SRC_COLS.source.w, [{ text: sourceText(note, facts) }], SRC, { color: colors.ink2, role: "src-source" });
  const els = [ref, fact, formula, source];
  return { els, h: Math.max(...els.map((e) => e.h)) };
}

const ROW_PAD = 0.06;
const SRC_HEAD_H = pt(SRC.line) + 0.12;

function aiNoteHeight(text: string): number {
  return text ? 0.2 + wrap(text, SRC.size, CW - 0.25).length * pt(SRC.line) : 0;
}

function sourcesTop(title: string): number {
  return TITLE_Y + wrap(title, T.title.size, CW, true).slice(0, 2).length * pt(T.title.line) + 0.3;
}

function layoutSources(slide: SlideOf<"sources">, ctx: Ctx): DeckElement[] {
  const t = titleBlock(slide.title, [], ctx, slide.id);
  const els: DeckElement[] = [t.el];
  const top = t.bottom + 0.3;
  const head = (x: number, w: number, text: string) => textEl(x, top, w, [{ text }], SRC, { bold: true, color: colors.ink3, role: "src-head" }, true);
  els.push(
    head(SRC_COLS.ref.x, SRC_COLS.ref.w, "Ref."),
    head(SRC_COLS.fact.x, SRC_COLS.fact.w, "Cifra"),
    head(SRC_COLS.formula.x, SRC_COLS.formula.w, "Calcul"),
    head(SRC_COLS.source.x, SRC_COLS.source.w, "Sursa"),
  );
  let y = top + SRC_HEAD_H;
  els.push(rule(M, y - 0.06, RIGHT, colors.control));
  for (const note of slide.notes) {
    const row = noteRow(note, ctx.factById, y + ROW_PAD);
    els.push(...row.els);
    y += row.h + 2 * ROW_PAD;
    els.push(rule(M, y, RIGHT));
  }
  if (slide.aiNote) {
    const h = aiNoteHeight(slide.aiNote);
    const ny = Math.max(y + 0.2, BODY_BOTTOM - h + 0.2);
    els.push(...verifiedDisc(M, ny + (pt(SRC.line) - 0.14) / 2, 0.14));
    els.push(textEl(M + 0.25, ny, CW - 0.25, [{ text: slide.aiNote }], SRC, { color: colors.ink2, role: "ai-note" }));
    if (ny + h - 0.2 > BODY_BOTTOM + 0.01) ctx.warnings.push(`${slide.id}: the AI note runs into the strip`);
  }
  if (y > BODY_BOTTOM + 0.01) ctx.warnings.push(`${slide.id}: the sources table overflows by ${(y - BODY_BOTTOM).toFixed(2)} in`);
  return els;
}

/** Splits a sources slide into pages that fit; one slide stays one page when it fits. */
function paginateSources(slide: SlideOf<"sources">, facts: ReadonlyMap<string, Fact>): SlideOf<"sources">[] {
  const top = sourcesTop(`${slide.title} (1/2)`) + SRC_HEAD_H;
  const room = BODY_BOTTOM - top;
  const heights = slide.notes.map((n) => noteRow(n, facts, 0).h + 2 * ROW_PAD);
  const noteH = aiNoteHeight(slide.aiNote);
  const pages: SourceNote[][] = [[]];
  let used = 0;
  slide.notes.forEach((note, i) => {
    const h = heights[i] ?? 0;
    const page = pages[pages.length - 1];
    if (page && page.length > 0 && used + h > room) {
      pages.push([note]);
      used = h;
    } else {
      page?.push(note);
      used += h;
    }
  });
  if (used + noteH > room && (pages[pages.length - 1]?.length ?? 0) > 0) pages.push([]);
  if (pages.length === 1) return [slide];
  return pages.map((notes, i) => ({
    ...slide,
    id: i === 0 ? slide.id : `${slide.id}-${i + 1}`,
    title: `${slide.title} (${i + 1}/${pages.length})`,
    notes,
    aiNote: i === pages.length - 1 ? slide.aiNote : "",
  }));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * The deck as it is drawn: the same slides, except that a long "sources" slide is split
 * into numbered pages. Both renderers and the web app's thumbnails should use this list.
 */
export function expandSlides(deck: Deck, facts: readonly Fact[] = []): Slide[] {
  const byId = new Map(facts.map((f) => [f.id, f]));
  return deck.slides.flatMap<Slide>((s) => (s.type === "sources" ? paginateSources(s, byId) : [s]));
}

/** Lays out one slide; pass `index`/`total` from `expandSlides` for the page number. */
export function layoutSlide(slide: Slide, context: DeckContext): SlideLayout {
  const ctx = makeCtx(context);
  let body: DeckElement[];
  switch (slide.type) {
    case "title":
      body = layoutTitle(slide, ctx);
      break;
    case "summary":
      body = layoutSummary(slide, ctx);
      break;
    case "kpis":
      body = layoutKpis(slide, ctx);
      break;
    case "insight":
      body = layoutInsight(slide, ctx);
      break;
    case "recommendations":
      body = layoutRecommendations(slide, ctx);
      break;
    case "next":
      body = layoutNext(slide, ctx);
      break;
    case "sources":
      body = layoutSources(slide, ctx);
      break;
  }
  return { slideId: slide.id, elements: [...body, ...strip(slide, ctx)], warnings: ctx.warnings };
}

/** Every slide of the deck, laid out and numbered. */
export function layoutDeck(deck: Deck, series: readonly Series[], facts: readonly Fact[]): SlideLayout[] {
  const slides = expandSlides(deck, facts);
  return slides.map((slide, i) => layoutSlide(slide, { deck, series, facts, index: i + 1, total: slides.length }));
}

/** The claims a slide shows (its DeckText fragments with a claim id). */
export function slideClaimIds(slide: Slide): string[] {
  const texts: Array<DeckText | null> = [];
  switch (slide.type) {
    case "title":
      texts.push(slide.title);
      break;
    case "summary":
    case "recommendations":
      texts.push(...slide.items);
      break;
    case "insight":
      texts.push(slide.title, slide.body, slide.hypothesis);
      break;
    case "next":
      texts.push(...slide.questions);
      break;
    default:
      break;
  }
  return texts.flatMap((t) => (t?.claimId ? [t.claimId] : []));
}

/** The worst status among a slide's claims, or null when it shows no claim. */
export function worstClaimStatus(slide: Slide, statuses: Readonly<Record<string, ClaimStatus>>): ClaimStatus | null {
  let worst: ClaimStatus | null = null;
  for (const id of slideClaimIds(slide)) {
    const s = statuses[id];
    if (s && (worst === null || statusRank[s] > statusRank[worst])) worst = s;
  }
  return worst;
}

/** A short plain-text name for a slide, for thumbnails and screen readers. */
export function slideName(slide: Slide): string {
  switch (slide.type) {
    case "title":
    case "insight":
      return slide.title.text;
    default:
      return slide.title;
  }
}
