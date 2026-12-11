// Chart layout: one ChartSpec + the series → a native plot (marks and gridlines) plus text
// elements for the title, axis ticks, direct labels and the highlight. Newsroom grammar:
// one teal focus, grey context, labels on the data instead of a legend, whole numbers on
// axes (PowerPoint formats chart numbers with the viewer's locale; our text does not).

import type { ChartSpec, FactUnit, Series, SeriesPoint } from "../../shared/contract.js";
import { colors, deckStroke, deckType } from "../theme.js";
import type { DeckElement, PlotModel, PlotSeries, Run, TextElement } from "./elements.js";
import { capitalize, formatTick, formatValue, isIsoDate, MONTHS_RO, MONTHS_SHORT_RO, parseIsoDate, shortDate } from "./format.js";
import { ellipsize, textWidth, wrap } from "./text.js";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MonthNames {
  current: string; // "noiembrie"
  previous: string; // "octombrie"
  currentShort: string; // "nov."
  previousShort: string; // "oct."
  /** ISO range of the current month's daily points, if any daily series exists. */
  currentRange: [string, string] | null;
  previousRange: [string, string] | null;
}

/** Month names read from the daily series (points = current month, compare = previous). */
export function monthNames(series: readonly Series[]): MonthNames {
  const daily = series.find((s) => s.kind === "daily" && s.points.length > 0 && isIsoDate(s.points[0]?.x ?? ""));
  const first = daily ? parseIsoDate(daily.points[0]?.x ?? "") : null;
  if (!daily || !first) {
    return { current: "luna curentă", previous: "luna trecută", currentShort: "luna curentă", previousShort: "luna trecută", currentRange: null, previousRange: null };
  }
  const cmp = daily.compare && daily.compare.length > 0 ? parseIsoDate(daily.compare[0]?.x ?? "") : null;
  const cur = first.month - 1;
  const prev = cmp ? cmp.month - 1 : (cur + 11) % 12;
  const range = (pts: readonly SeriesPoint[]): [string, string] | null => {
    const xs = pts.map((p) => p.x).filter(isIsoDate).sort();
    return xs.length > 0 ? [xs[0] ?? "", xs[xs.length - 1] ?? ""] : null;
  };
  return {
    current: MONTHS_RO[cur] ?? "",
    previous: MONTHS_RO[prev] ?? "",
    currentShort: MONTHS_SHORT_RO[cur] ?? "",
    previousShort: MONTHS_SHORT_RO[prev] ?? "",
    currentRange: range(daily.points),
    previousRange: daily.compare ? range(daily.compare) : null,
  };
}

// ---------------------------------------------------------------------------
// Scales
// ---------------------------------------------------------------------------

const NICE = [1, 2, 2.5, 3, 4, 5];

/** A value range with 3–6 whole-number intervals and the least empty space. */
export function niceScale(minVal: number, maxVal: number): { min: number; max: number; step: number } {
  const lo = Math.min(0, minVal);
  const hi = Math.max(0, maxVal);
  const span = hi - lo;
  if (!(span > 0)) return { min: lo, max: lo + 1, step: 1 };
  let best: { min: number; max: number; step: number; waste: number; intervals: number } | null = null;
  const exp = Math.floor(Math.log10(span / 4));
  for (let e = exp - 1; e <= exp + 2; e++) {
    for (const m of NICE) {
      const step = Math.round(m * 10 ** e * 1e6) / 1e6;
      if (step < 1 || !Number.isInteger(step)) continue; // ticks stay whole numbers
      const min = Math.floor(lo / step) * step;
      const max = Math.ceil(hi / step) * step;
      const intervals = Math.round((max - min) / step);
      if (intervals < 2 || intervals > 6) continue;
      const waste = max - min - span;
      const better =
        !best ||
        (intervals >= 3 && best.intervals < 3) ||
        ((intervals >= 3) === (best.intervals >= 3) &&
          (waste < best.waste - 1e-9 || (Math.abs(waste - best.waste) < 1e-9 && intervals < best.intervals)));
      if (better) best = { min, max, step, waste, intervals };
    }
  }
  if (best) return { min: best.min, max: best.max, step: best.step };
  const step = Math.max(1, Math.ceil(span / 4));
  return { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step, step };
}

// ---------------------------------------------------------------------------
// Series naming and context
// ---------------------------------------------------------------------------

const MEMBER_NAMES: Record<string, string> = { mobile: "Mobil", desktop: "Desktop", tablet: "Tabletă" };

function family(id: string): string | null {
  const i = id.lastIndexOf(".");
  return i > 0 ? id.slice(0, i) : null;
}

/** "device.cr.daily.mobile" → "Mobil"; otherwise the part of the label after its last comma. */
function memberName(s: Series): string {
  const last = s.id.slice(s.id.lastIndexOf(".") + 1);
  const known = MEMBER_NAMES[last];
  if (known) return known;
  const comma = s.label.lastIndexOf(", ");
  return capitalize(comma >= 0 ? s.label.slice(comma + 2) : s.label);
}

interface Drawn {
  name: string;
  values: number[];
  role: "focus" | "context";
}

/** Context lines: the previous month (`compare`); without one, siblings of the same family, kind and unit (desktop next to mobile). */
function lineSeries(focus: Series, all: readonly Series[], months: MonthNames): Drawn[] {
  const fam = family(focus.id);
  const siblings = fam
    ? all.filter((s) => s.id !== focus.id && family(s.id) === fam && s.kind === focus.kind && s.unit === focus.unit && s.points.length > 0)
    : [];
  const align = (pts: readonly SeriesPoint[]): number[] => {
    if (focus.kind === "daily") return focus.points.map((_, i) => pts[i]?.y ?? Number.NaN);
    const byLabel = new Map(pts.map((p) => [p.x, p.y]));
    return focus.points.map((p) => byLabel.get(p.x) ?? Number.NaN);
  };
  const focusValues = focus.points.map((p) => p.y);
  // The contract's own context first: the previous month, as the chart titles say.
  if (focus.compare && focus.compare.length > 0) {
    return [
      { name: capitalize(months.previous), values: align(focus.compare), role: "context" },
      { name: capitalize(months.current), values: focusValues, role: "focus" },
    ];
  }
  if (siblings.length > 0) {
    return [
      ...siblings.slice(0, 2).map((s) => ({ name: memberName(s), values: align(s.points), role: "context" as const })),
      { name: memberName(focus), values: focusValues, role: "focus" },
    ];
  }
  return [{ name: memberName(focus), values: focusValues, role: "focus" }];
}

// ---------------------------------------------------------------------------
// Elements
// ---------------------------------------------------------------------------

const LABEL = deckType.label;
const LINE_IN = LABEL.line / 72;
const TITLE_SIZE = 14;
const TITLE_H = 0.34;

function label(x: number, y: number, w: number, runs: Run[] | string, opts: Partial<TextElement> = {}): TextElement {
  const lines = opts.h ? Math.max(1, Math.round((opts.h * 72) / LABEL.line)) : 1;
  return {
    kind: "text",
    x,
    y,
    w,
    h: lines * LINE_IN,
    runs: typeof runs === "string" ? [{ text: runs }] : runs,
    size: LABEL.size,
    lineHeight: LABEL.line,
    color: colors.ink3,
    align: "left",
    valign: "top",
    role: "chart-label",
    ...opts,
  };
}

function chartTitle(spec: ChartSpec, box: Box): TextElement {
  return {
    kind: "text",
    x: box.x,
    y: box.y,
    w: box.w,
    h: TITLE_H,
    runs: [{ text: ellipsize(spec.title, TITLE_SIZE, box.w, true) }],
    size: TITLE_SIZE,
    lineHeight: 18,
    color: colors.ink2,
    bold: true,
    role: "chart-title",
  };
}

function missing(spec: ChartSpec, box: Box, why: string): { elements: DeckElement[]; warnings: string[] } {
  return {
    elements: [
      chartTitle(spec, box),
      label(box.x, box.y + TITLE_H + 0.2, box.w, `Graficul nu poate fi desenat: ${why}.`, { color: colors.ink3, size: 14, lineHeight: 19, h: 0.6 }),
    ],
    warnings: [`chart ${spec.seriesId}: ${why}`],
  };
}

function finite(values: readonly number[]): number[] {
  return values.filter((v) => Number.isFinite(v));
}

/** Spreads vertically centred labels so none overlap, inside [top, bottom]. */
function spread(ys: number[], gap: number, top: number, bottom: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) {
    const prev = order[k - 1];
    const cur = order[k];
    if (prev && cur && cur.y - prev.y < gap) cur.y = prev.y + gap;
  }
  const last = order[order.length - 1];
  if (last && last.y > bottom) {
    const shift = last.y - bottom;
    for (const o of order) o.y -= shift;
  }
  const first = order[0];
  if (first && first.y < top) {
    const shift = top - first.y;
    for (const o of order) o.y += shift;
  }
  const out = [...ys];
  for (const o of order) out[o.i] = o.y;
  return out;
}

function categoryLabel(x: string): string {
  return isIsoDate(x) ? shortDate(x) : x;
}

function layoutLine(spec: ChartSpec, focus: Series, all: readonly Series[], box: Box, months: MonthNames) {
  const drawn = lineSeries(focus, all, months);
  const unit: FactUnit = focus.unit;
  const values = drawn.flatMap((d) => finite(d.values));
  if (values.length === 0) return missing(spec, box, `seria „${focus.id}” nu are valori`);
  const scale = niceScale(Math.min(...values), Math.max(...values));
  const ticks: number[] = [];
  for (let v = scale.min; v <= scale.max + scale.step / 2; v += scale.step) ticks.push(v);

  const n = focus.points.length;
  const hi = spec.highlight === null ? -1 : focus.points.findIndex((p) => p.x === spec.highlight);
  const hlH = hi >= 0 ? 0.32 : 0.1;
  const tickTexts = ticks.map((t) => formatTick(t, unit));
  const yLabelW = Math.max(...tickTexts.map((t) => textWidth(t, LABEL.size))) + 0.12;
  const endW = Math.min(1.7, Math.max(...drawn.map((d) => textWidth(d.name, LABEL.size, d.role === "focus"))) + 0.18);
  const xLabelH = 0.34;
  const plot: Box = {
    x: box.x + yLabelW,
    y: box.y + TITLE_H + hlH,
    w: box.w - yLabelW - endW,
    h: box.h - TITLE_H - hlH - xLabelH,
  };
  const band = plot.w / Math.max(1, n);
  const xAt = (i: number) => plot.x + (i + 0.5) * band;
  const yAt = (v: number) => plot.y + plot.h * (1 - (v - scale.min) / (scale.max - scale.min));

  const elements: DeckElement[] = [chartTitle(spec, box)];

  // Value ticks, right-aligned left of the plot.
  ticks.forEach((t, k) => {
    elements.push(label(box.x, yAt(t) - LINE_IN / 2, yLabelW - 0.12, tickTexts[k] ?? "", { align: "right", valign: "middle", role: "chart-tick" }));
  });

  // Category labels: weekly for a month of days, every one otherwise.
  const daily = focus.kind === "daily";
  const every = daily ? (n > 14 ? 7 : n > 8 ? 2 : 1) : 1;
  for (let i = 0; i < n; i += every) {
    const text = categoryLabel(focus.points[i]?.x ?? "");
    const w = daily ? 1.0 : Math.max(0.6, band - 0.04);
    elements.push(label(xAt(i) - w / 2, plot.y + plot.h + 0.07, w, text, { align: "center", role: "chart-category" }));
  }

  const plotSeries: PlotSeries[] = drawn.map((d) => ({
    name: d.name,
    values: d.values,
    color: d.role === "focus" ? colors.dataFocus : colors.dataContext,
    width: d.role === "focus" ? deckStroke.focusSeries : deckStroke.contextSeries,
    role: d.role,
  }));
  const model: PlotModel = {
    type: "line",
    categories: focus.points.map((p) => categoryLabel(p.x)),
    series: plotSeries,
    min: scale.min,
    max: scale.max,
    step: scale.step,
    gapWidth: 0,
    baseline: true,
    altText: `${spec.title}. ${drawn.map((d) => d.name).join(", ")}.`,
  };
  elements.push({ kind: "chart", ...plot, plot: model });

  // Direct labels at the end of each line, instead of a legend.
  const ends = drawn.map((d) => {
    let j = d.values.length - 1;
    while (j >= 0 && !Number.isFinite(d.values[j] ?? Number.NaN)) j--;
    return { d, j, y: j >= 0 ? yAt(d.values[j] ?? 0) : plot.y + plot.h };
  });
  const placed = spread(
    ends.map((e) => e.y),
    LINE_IN * 0.95,
    plot.y + LINE_IN / 2,
    plot.y + plot.h - LINE_IN / 2,
  );
  ends.forEach((e, k) => {
    const x = xAt(Math.max(0, e.j)) + 0.1;
    const focusRole = e.d.role === "focus";
    elements.push(
      label(x, (placed[k] ?? e.y) - LINE_IN / 2, box.x + box.w - x, [{ text: e.d.name, bold: focusRole }], {
        color: focusRole ? colors.ink : colors.ink3,
        valign: "middle",
        role: "chart-direct-label",
      }),
    );
  });

  // The highlighted point: a marker line, a dot on the focus line, its date and value.
  const focusValues = drawn.find((d) => d.role === "focus")?.values ?? [];
  const hv = hi >= 0 ? focusValues[hi] : undefined;
  if (hi >= 0 && hv !== undefined && Number.isFinite(hv)) {
    const x = xAt(hi);
    const text = `${categoryLabel(focus.points[hi]?.x ?? "")}: ${formatValue(hv, unit)}`;
    const w = textWidth(text, LABEL.size, true) + 0.08;
    const lx = Math.min(Math.max(x - w / 2, plot.x), plot.x + plot.w - w);
    elements.push(label(lx, plot.y - hlH, w, [{ text, bold: true }], { color: colors.ink, align: "center", role: "chart-highlight" }));
    elements.push({ kind: "line", x1: x, y1: plot.y - hlH + LINE_IN + 0.02, x2: x, y2: plot.y + plot.h, color: colors.control, width: deckStroke.axis, dash: true });
    const d = 0.12;
    elements.push({ kind: "ellipse", x: x - d / 2, y: yAt(hv) - d / 2, w: d, h: d, fill: colors.dataFocus, stroke: colors.surface, strokeWidth: 1 });
  }
  return { elements, warnings: [] as string[] };
}

function layoutBars(spec: ChartSpec, focus: Series, box: Box, months: MonthNames, dir: "bar" | "col") {
  const unit = focus.unit;
  const pts = focus.points.filter((p) => Number.isFinite(p.y));
  if (pts.length === 0) return missing(spec, box, `seria „${focus.id}” nu are valori`);
  const values = pts.map((p) => p.y);
  const cats = pts.map((p) => categoryLabel(p.x));
  const highlight = spec.highlight === null ? -1 : pts.findIndex((p) => p.x === spec.highlight);
  const compareBy = new Map((focus.compare ?? []).map((p) => [p.x, p.y]));
  const colorOf = (i: number) => (highlight < 0 || i === highlight ? colors.dataFocus : colors.dataContext);
  const min = Math.min(0, ...values);
  let max = Math.max(0, ...values);
  if (max <= min) max = min + 1;
  const n = pts.length;
  const elements: DeckElement[] = [chartTitle(spec, box)];
  const warnings: string[] = [];

  const valueRuns = (i: number): Run[] => {
    const v = values[i] ?? 0;
    const runs: Run[] = [{ text: formatValue(v, unit), bold: true, color: colors.ink }];
    const prev = focus.kind === "categorical" ? compareBy.get(pts[i]?.x ?? "") : focus.compare?.[i]?.y;
    if (dir === "bar" && prev !== undefined && Number.isFinite(prev)) {
      runs.push({ text: `   ${months.previousShort}: ${formatValue(prev, unit)}`, color: colors.ink3 });
    }
    return runs;
  };

  if (dir === "bar") {
    // Category names left, bars, values right of each bar; first category on top.
    const labelW = Math.min(box.w * 0.36, Math.max(...cats.map((c) => textWidth(c, LABEL.size, true))) + 0.06);
    const runsAll = cats.map((_, i) => valueRuns(i));
    const valueW = Math.max(...runsAll.map((r) => r.reduce((s, run) => s + textWidth(run.text, LABEL.size, run.bold), 0))) + 0.16;
    const plot: Box = { x: box.x + labelW + 0.14, y: box.y + TITLE_H + 0.06, w: box.w - labelW - 0.14 - valueW, h: box.h - TITLE_H - 0.06 };
    const band = plot.h / n;
    const barH = Math.min(0.42, band * 0.64);
    const gapWidth = Math.min(500, Math.max(10, (band / barH - 1) * 100));
    const xAt = (v: number) => plot.x + (plot.w * (v - min)) / (max - min);
    cats.forEach((c, i) => {
      const cy = plot.y + (i + 0.5) * band;
      const lines = wrap(c, LABEL.size, labelW, i === highlight).slice(0, 2);
      if (wrap(c, LABEL.size, labelW, i === highlight).length > 2) lines[1] = ellipsize(lines[1] ?? "", LABEL.size, labelW, i === highlight);
      const h = lines.length * LINE_IN;
      elements.push(
        label(box.x, cy - h / 2, labelW, [{ text: lines.join(" "), bold: i === highlight }], {
          h,
          align: "right",
          valign: "middle",
          color: i === highlight ? colors.ink : colors.ink2,
          role: "chart-category",
        }),
      );
      const v = values[i] ?? 0;
      const end = xAt(Math.max(v, 0));
      elements.push(label(end + 0.08, cy - LINE_IN / 2, box.x + box.w - end - 0.08, runsAll[i] ?? [], { valign: "middle", role: "chart-value" }));
    });
    // PowerPoint draws a horizontal bar chart's first category at the bottom: reverse.
    const order = cats.map((_, i) => n - 1 - i);
    const model: PlotModel = {
      type: "bar",
      barDir: "bar",
      categories: order.map((i) => cats[i] ?? ""),
      series: [{ name: focus.label, values: order.map((i) => values[i] ?? 0), color: colors.dataFocus, width: 0, role: "focus" }],
      pointColors: order.map((i) => colorOf(i)),
      min,
      max,
      step: 0,
      gapWidth: Math.round(gapWidth),
      baseline: true,
      altText: `${spec.title}. ${cats.map((c, i) => `${c}: ${formatValue(values[i] ?? 0, unit)}`).join("; ")}.`,
    };
    elements.push({ kind: "chart", ...plot, plot: model });
    return { elements, warnings };
  }

  // Columns: values above, categories below.
  const daily = focus.kind === "daily";
  const catLines = daily ? 1 : 2;
  const valueH = LINE_IN + 0.06;
  const plot: Box = { x: box.x, y: box.y + TITLE_H + valueH, w: box.w, h: box.h - TITLE_H - valueH - catLines * LINE_IN - 0.1 };
  const band = plot.w / n;
  const barW = Math.min(0.9, band * 0.66);
  const gapWidth = Math.min(500, Math.max(10, (band / barW - 1) * 100));
  const yAt = (v: number) => plot.y + plot.h * (1 - (v - min) / (max - min));
  const maxIndex = values.indexOf(Math.max(...values));
  const every = daily ? (n > 14 ? 7 : n > 8 ? 2 : 1) : 1;
  // Category names under narrow columns: the largest size at which no word has to break.
  // Labels wrap inside a gap from their neighbours; only a single long word may use the full band.
  const catW = daily ? 1.0 : band - 0.04;
  const gapW = band - 0.18;
  const longest = (c: string, size: number, bold: boolean) => Math.max(...c.split(/\s+/).map((word) => textWidth(word, size, bold)));
  const sizes = [LABEL.size, 11, 10];
  const catSize =
    sizes.find((size) => cats.every((c, i) => longest(c, size, i === highlight) <= gapW)) ??
    sizes.find((size) => cats.every((c, i) => longest(c, size, i === highlight) <= catW)) ??
    10;
  const catLine = Math.round(catSize * (LABEL.line / LABEL.size));
  cats.forEach((c, i) => {
    const cx = plot.x + (i + 0.5) * band;
    const labelled = !daily || i === highlight || i === maxIndex;
    if (labelled) {
      const runs = valueRuns(i);
      const w = Math.max(band, runs.reduce((s, r) => s + textWidth(r.text, LABEL.size, r.bold), 0) + 0.08);
      const v = values[i] ?? 0;
      elements.push(label(cx - w / 2, yAt(Math.max(v, 0)) - LINE_IN - 0.04, w, runs, { align: "center", role: "chart-value" }));
    }
    if (i % every === 0) {
      const wrapW = Math.min(catW, Math.max(gapW, longest(c, catSize, i === highlight)));
      const all = daily ? [c] : wrap(c, catSize, wrapW, i === highlight);
      const lines = all.slice(0, 2);
      if (all.length > 2) lines[1] = ellipsize(`${lines[1] ?? ""} ${all.slice(2).join(" ")}`, catSize, wrapW, i === highlight);
      elements.push(
        label(cx - catW / 2, plot.y + plot.h + 0.07, catW, [{ text: lines.join("\n"), bold: i === highlight }], {
          h: (lines.length * catLine) / 72,
          size: catSize,
          lineHeight: catLine,
          align: "center",
          color: i === highlight ? colors.ink : colors.ink3,
          role: "chart-category",
        }),
      );
    }
  });
  if (!daily && cats.some((c, i) => wrap(c, catSize, Math.min(catW, Math.max(gapW, longest(c, catSize, i === highlight))), i === highlight).length > 2)) warnings.push(`chart ${spec.seriesId}: category labels cut to two lines`);
  const model: PlotModel = {
    type: "bar",
    barDir: "col",
    categories: cats,
    series: [{ name: focus.label, values, color: colors.dataFocus, width: 0, role: "focus" }],
    pointColors: cats.map((_, i) => colorOf(i)),
    min,
    max,
    step: 0,
    gapWidth: Math.round(gapWidth),
    baseline: true,
    altText: `${spec.title}.`,
  };
  elements.push({ kind: "chart", ...plot, plot: model });
  return { elements, warnings };
}

/** Lays out one chart inside `box` (title included). */
export function layoutChart(spec: ChartSpec, series: readonly Series[], box: Box, months: MonthNames): { elements: DeckElement[]; warnings: string[] } {
  const focus = series.find((s) => s.id === spec.seriesId);
  if (!focus) return missing(spec, box, `seria „${spec.seriesId}” lipsește din date`);
  if (focus.points.length === 0) return missing(spec, box, `seria „${spec.seriesId}” nu are puncte`);
  if (spec.kind === "line") return layoutLine(spec, focus, series, box, months);
  return layoutBars(spec, focus, box, months, spec.kind === "bar" ? "bar" : "col");
}
