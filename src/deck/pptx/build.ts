// Renderer 1, environment-neutral: Deck → .pptx bytes with pptxgenjs, for PowerPoint and
// Google Slides. No Node APIs: the CLI writes the bytes to disk (./index.ts) and the web app
// builds the reviewed deck in the browser and downloads it, so both files come from this code.
// It draws the display list from src/deck/layout, the same one the HTML preview draws:
// Arial only, native charts (marks and gridlines) with our own ro-RO labels around them,
// status and station glyphs as native shapes, and the provenance strip on every slide.

import JSZip from "jszip";
import pptxgenModule from "pptxgenjs";
import type { Deck, Fact, Series } from "../../shared/contract.js";
import { pptxSubject } from "../approval.js";
import { layoutDeck } from "../layout/index.js";
import type { ChartElement, DeckElement, PlotModel, TextElement } from "../layout/index.js";
import { fonts, pptxColor } from "../theme.js";

// pptxgenjs ships CommonJS types for an ES default export; take the class from either shape.
type PptxGenJSClass = typeof import("pptxgenjs").default;
type Pres = InstanceType<PptxGenJSClass>;
type PptxSlide = ReturnType<Pres["addSlide"]>;
type TextProps = Exclude<Parameters<PptxSlide["addText"]>[0], string>[number];
type ChartOpts = NonNullable<Parameters<PptxSlide["addChart"]>[2]>;
type ChartMulti = Extract<Parameters<PptxSlide["addChart"]>[0], unknown[]>[number];
const PptxGenJS = ((pptxgenModule as unknown as { default?: PptxGenJSClass }).default ?? pptxgenModule) as PptxGenJSClass;

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const LANG = "ro-RO";

function drawText(slide: PptxSlide, el: TextElement): void {
  const runs: TextProps[] = el.runs.map((r) => ({
    text: r.text,
    options: {
      bold: r.bold ?? el.bold ?? false,
      color: pptxColor(r.color ?? el.color),
      fontSize: r.size ?? el.size,
      fontFace: fonts.deck,
      lang: LANG,
      ...(r.highlight ? { highlight: pptxColor(r.highlight) } : {}),
    },
  }));
  slide.addText(runs, {
    x: el.x,
    y: el.y,
    w: el.w,
    h: el.h,
    margin: 0,
    align: el.align ?? "left",
    valign: el.valign ?? "top",
    lineSpacing: el.lineHeight,
    fontFace: fonts.deck,
    fontSize: el.size,
    color: pptxColor(el.color),
    fit: "none",
    wrap: true,
    lang: LANG,
    objectName: el.role,
  });
}

function stroke(color: string | undefined, width: number | undefined, dash?: boolean) {
  return color ? { line: { color: pptxColor(color), width: width ?? 0.75, dashType: dash ? ("dash" as const) : ("solid" as const) } } : {};
}

function fill(color: string | undefined) {
  return color ? { fill: { color: pptxColor(color) } } : {};
}

function drawShape(slide: PptxSlide, el: Exclude<DeckElement, TextElement | ChartElement>): void {
  switch (el.kind) {
    case "line": {
      const w = Math.abs(el.x2 - el.x1);
      const h = Math.abs(el.y2 - el.y1);
      slide.addShape("line", {
        x: Math.min(el.x1, el.x2),
        y: Math.min(el.y1, el.y2),
        w,
        h,
        flipV: (el.x2 - el.x1) * (el.y2 - el.y1) < 0,
        ...stroke(el.color, el.width, el.dash),
      });
      return;
    }
    case "rect":
      slide.addShape("rect", { x: el.x, y: el.y, w: el.w, h: el.h, ...fill(el.fill), ...stroke(el.stroke, el.strokeWidth) });
      return;
    case "ellipse":
      slide.addShape("ellipse", { x: el.x, y: el.y, w: el.w, h: el.h, ...fill(el.fill), ...stroke(el.stroke, el.strokeWidth) });
      return;
    case "path": {
      const points = el.points.map(([x, y]) => ({ x, y }));
      // "custGeom" works at runtime but is missing from pptxgenjs's SHAPE_NAME type.
      slide.addShape("custGeom" as Parameters<PptxSlide["addShape"]>[0], {
        x: el.x,
        y: el.y,
        w: el.w,
        h: el.h,
        points: el.closed ? [...points, { close: true as const }] : points,
        ...fill(el.fill),
        ...stroke(el.stroke, el.strokeWidth),
      });
      return;
    }
  }
}

/** Shared chart options: the element box is the plot area; no native text at all. */
function baseChartOptions(el: ChartElement): ChartOpts {
  const p = el.plot;
  return {
    x: el.x,
    y: el.y,
    w: el.w,
    h: el.h,
    layout: { x: 0, y: 0, w: 1, h: 1 },
    chartArea: { roundedCorners: false },
    showLegend: false,
    showTitle: false,
    showValue: false,
    catAxisLabelPos: "none",
    valAxisLabelPos: "none",
    catAxisMajorTickMark: "none",
    valAxisMajorTickMark: "none",
    catAxisLineShow: p.baseline,
    catAxisLineColor: pptxColor("#7D8794"),
    catAxisLineSize: 0.75,
    valAxisLineShow: false,
    valAxisMinVal: p.min,
    valAxisMaxVal: p.max,
    ...(p.step > 0 ? { valAxisMajorUnit: p.step } : {}),
    valGridLine: p.step > 0 ? { color: pptxColor("#D7DCE2"), size: 0.75, style: "solid" } : { style: "none" },
    catGridLine: { style: "none" },
    lang: LANG,
    altText: p.altText,
    objectName: "chart",
  };
}

function drawChart(slide: PptxSlide, el: ChartElement): void {
  const p: PlotModel = el.plot;
  const base = baseChartOptions(el);
  const data = (s: PlotModel["series"][number]) => ({ name: s.name, labels: p.categories, values: s.values });
  if (p.type === "bar") {
    const s = p.series[0];
    if (!s) return;
    slide.addChart("bar", [data(s)], {
      ...base,
      barDir: p.barDir ?? "col",
      barGapWidthPct: p.gapWidth,
      chartColors: (p.pointColors ?? [s.color]).map(pptxColor),
    });
    return;
  }
  const lineOpts = (s: PlotModel["series"][number]): ChartOpts => ({
    chartColors: [pptxColor(s.color)],
    lineSize: s.width,
    lineDataSymbol: "none",
  });
  const only = p.series.length === 1 ? p.series[0] : undefined;
  if (only) {
    slide.addChart("line", [data(only)], { ...base, ...lineOpts(only) });
    return;
  }
  // One line group per series, so each keeps its own colour and width; context first, focus on top.
  const groups: ChartMulti[] = p.series.map((s) => ({ type: "line", data: [data(s)], options: lineOpts(s) }));
  slide.addChart(groups, { ...base, lineDataSymbol: "none" } as unknown as never[]);
}

/**
 * pptxgenjs writes one <a:pPr> before every run of a paragraph; the schema allows one,
 * first. PowerPoint tolerates the extras, stricter readers may not, so keep the first.
 */
async function keepFirstParagraphProps(file: Uint8Array): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(file);
  const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  for (const name of slides) {
    const xml = await zip.file(name)?.async("string");
    if (!xml) continue;
    const fixed = xml.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (para: string, inner: string) => {
      const firstRun = inner.indexOf("<a:r>");
      if (firstRun < 0) return para;
      const head = inner.slice(0, firstRun);
      const tail = inner.slice(firstRun).replace(/<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>/g, "");
      return `<a:p>${head}${tail}</a:p>`;
    });
    zip.file(name, fixed);
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export interface DeckPptxOptions {
  /** Layout warnings (text that overflows its box...); the CLI prints them. */
  onWarning?: (message: string) => void;
}

/** The deck as .pptx bytes (13.333 x 7.5 in, Arial, native charts), in Node or in a browser. */
export async function deckPptxBytes(deck: Deck, series: Series[], facts: Fact[], options: DeckPptxOptions = {}): Promise<Uint8Array> {
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pres.theme = { headFontFace: fonts.deck, bodyFontFace: fonts.deck };
  pres.title = deck.title;
  // The machine-readable "generated with AI" note (AI Act art. 50(2)) stays in both states.
  pres.subject = pptxSubject(deck);
  pres.company = "ProofDeck";
  pres.author = "ProofDeck";

  const layouts = layoutDeck(deck, series, facts);
  for (const layout of layouts) {
    const slide = pres.addSlide();
    slide.background = { color: "FFFFFF" };
    for (const el of layout.elements) {
      if (el.kind === "text") drawText(slide, el);
      else if (el.kind === "chart") drawChart(slide, el);
      else drawShape(slide, el);
    }
    for (const w of layout.warnings) options.onWarning?.(w);
  }
  const raw = (await pres.write({ outputType: "uint8array" })) as Uint8Array;
  return keepFirstParagraphProps(raw);
}
