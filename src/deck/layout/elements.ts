// A renderer-neutral display list. `layoutSlide` turns one contract `Slide` into these
// elements, in inches on the 13.333 x 7.5 in slide; the .pptx renderer and the HTML preview
// both draw exactly this list, which is how the preview equals the export.

export type Align = "left" | "center" | "right";
export type VAlign = "top" | "middle" | "bottom";

/** A run of text with its own formatting. */
export interface Run {
  text: string;
  bold?: boolean;
  color?: string; // "#RRGGBB"; defaults to the element colour
  size?: number; // pt; defaults to the element size
  highlight?: string; // background band behind the run
  /** Fact references ("F3") behind a number in this run, shown as pins in the preview. */
  factRefs?: string[];
}

/** One paragraph, top-anchored by default, wrapping inside `w`, with exact line spacing. */
export interface TextElement {
  kind: "text";
  x: number;
  y: number;
  w: number;
  h: number;
  runs: Run[];
  size: number; // pt
  lineHeight: number; // pt, exact
  color: string;
  bold?: boolean;
  align?: Align;
  valign?: VAlign;
  /** What it is, for tests and for the preview's data attributes: "title", "body", "strip-left"... */
  role?: string;
}

export interface LineElement {
  kind: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number; // pt
  dash?: boolean;
}

export interface RectElement {
  kind: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number; // pt
}

export interface EllipseElement {
  kind: "ellipse";
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number; // pt
}

/** A polyline or polygon; points are in inches, relative to (x, y). */
export interface PathElement {
  kind: "path";
  x: number;
  y: number;
  w: number;
  h: number;
  points: ReadonlyArray<readonly [number, number]>;
  closed: boolean;
  fill?: string;
  stroke?: string;
  strokeWidth?: number; // pt
}

export interface PlotSeries {
  name: string;
  /** NaN marks a missing point. */
  values: number[];
  color: string;
  width: number; // pt, line charts
  role: "focus" | "context";
}

/**
 * The native part of a chart: marks and gridlines only. All of its text (title, axis
 * labels, direct labels, annotations) is separate text elements around it, so the
 * .pptx chart's plot area is exactly the element box.
 */
export interface PlotModel {
  type: "line" | "bar";
  /** Bars only: "col" vertical, "bar" horizontal. For "bar", index 0 is drawn at the bottom. */
  barDir?: "col" | "bar";
  categories: string[];
  /** Drawn in order, so the focus series comes last and sits on top. */
  series: PlotSeries[];
  /** Bars with one series: one colour per point. */
  pointColors?: string[];
  min: number;
  max: number;
  /** Gridline step; 0 means no gridlines. */
  step: number;
  /** Bars: gap between bars as a percentage of a bar's thickness (PowerPoint's gap width). */
  gapWidth: number;
  /** A line along the value axis zero (line and column charts: bottom; bar charts: left). */
  baseline: boolean;
  altText: string;
}

export interface ChartElement {
  kind: "chart";
  x: number;
  y: number;
  w: number;
  h: number;
  plot: PlotModel;
}

export type DeckElement = TextElement | LineElement | RectElement | EllipseElement | PathElement | ChartElement;

export interface SlideLayout {
  /** The id of the (possibly continued) slide this layout draws. */
  slideId: string;
  elements: DeckElement[];
  /** Fit problems found while laying out, for the console; empty when everything fits. */
  warnings: string[];
}
