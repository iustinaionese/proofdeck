// Design tokens of "Linia" (docs/research/design.md, sections 2 and 4), shared by the
// .pptx renderer, the HTML slide preview and the web app. Colour is evidence: chrome is
// ink and grey; colour appears only for a status or for data.

import type { ClaimStatus } from "../shared/contract.js";

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

export const colors = {
  ink: "#0F1419", // text, buttons, the line (18.5:1)
  ink2: "#3A4350", // secondary text (10:1)
  ink3: "#5B6674", // labels (4.8:1 or more on every surface)
  control: "#7D8794", // borders, axes (3.3:1)
  rule: "#D7DCE2", // hairlines
  canvas: "#F2F4F6", // ground
  surface: "#FFFFFF", // panels, slides
  sunk: "#E7EBEF", // hover
  verified: "#1B4FD1",
  verifiedText: "#163FA6", // on verifiedTint
  verifiedTint: "#E7EEFD",
  toCheckBand: "#FFD94D", // the highlighter
  toCheckText: "#7A5100", // on toCheckTint
  toCheckTint: "#FFF3C4",
  toCheckRing: "#9A6A00",
  blocked: "#C8331E",
  blockedText: "#A3220F", // on blockedTint
  blockedTint: "#FDE8E4",
  dataFocus: "#008E99", // the one series a chart is about
  dataContext: "#C5CCD4", // everything else, always direct-labelled
} as const;

export type ColorToken = keyof typeof colors;
/** A colour as "#RRGGBB". */
export type Hex = (typeof colors)[ColorToken] | `#${string}`;

/** pptxgenjs wants hex without "#". */
export function pptxColor(hex: string): string {
  return hex.replace(/^#/, "").toUpperCase();
}

// ---------------------------------------------------------------------------
// Status: shape and word always come with the colour (ochre and red collapse for deuteranopes)
// ---------------------------------------------------------------------------

export type StatusGlyphShape = "disc-check" | "ring" | "square-bar";

export interface StatusStyle {
  label: string; // Romanian word shown next to the glyph
  glyph: StatusGlyphShape;
  solid: string; // glyph colour
  text: string; // text colour on `tint`
  tint: string; // badge background
  band?: string; // highlighter band on the phrase (to check only)
}

export const statusStyles: Record<ClaimStatus, StatusStyle> = {
  verified: { label: "Verificat", glyph: "disc-check", solid: colors.verified, text: colors.verifiedText, tint: colors.verifiedTint },
  to_check: {
    label: "De verificat",
    glyph: "ring",
    solid: colors.toCheckRing,
    text: colors.toCheckText,
    tint: colors.toCheckTint,
    band: colors.toCheckBand,
  },
  blocked: { label: "Blocat", glyph: "square-bar", solid: colors.blocked, text: colors.blockedText, tint: colors.blockedTint },
};

/** Higher is worse: a slide shows the worst status of its claims. */
export const statusRank: Record<ClaimStatus, number> = { verified: 0, to_check: 1, blocked: 2 };

/** The check inside the verified disc, as a polyline in a unit box (0..1). */
export const checkMark: ReadonlyArray<readonly [number, number]> = [
  [0.27, 0.53],
  [0.44, 0.69],
  [0.74, 0.35],
];

/** The bar inside the blocked square, in a unit box (0..1). */
export const blockedBar = { x: 0.24, y: 0.42, w: 0.52, h: 0.16 } as const;

// ---------------------------------------------------------------------------
// Stations: the pipeline line and every route drawn from it
// ---------------------------------------------------------------------------

export type StationState = "done" | "current" | "pending";

/** Sizes in px at the web scale; the deck uses `deckStation` (inches). */
export const stations = {
  line: 4, // px, the ink line between reached stations
  lineUnreached: 2, // px, dashed
  done: { size: 20, fill: colors.ink },
  current: { size: 28, ring: colors.ink, halo: colors.rule },
  pending: { size: 20, ring: colors.ink, fill: colors.surface },
} as const;

// ---------------------------------------------------------------------------
// Type
// ---------------------------------------------------------------------------

export const fonts = {
  /** Web interface. Load 400/600/700 from @fontsource; each file has latin-ext (ă, â, î, ș, ț). */
  ui: '"Atkinson Hyperlegible Next", system-ui, sans-serif',
  /** Every number computed by code, in the web app (fixed pitch, slashed zero). */
  mono: '"Atkinson Hyperlegible Mono", ui-monospace, monospace',
  /** The deck and its preview: Arial only (Microsoft cloud fonts and Google Docs both have it). */
  deck: "Arial",
  /** CSS stack for the preview; Liberation Sans has Arial's metrics. */
  deckCss: 'Arial, "Liberation Sans", Helvetica, sans-serif',
} as const;

export interface TypeStep {
  size: number;
  line: number;
}

/** Web type scale, px: size / line height. 16/24 is the floor for screen share. */
export const webType = {
  hero: { size: 40, line: 44 },
  title: { size: 28, line: 34 },
  section: { size: 20, line: 28 },
  claim: { size: 18, line: 28 },
  body: { size: 16, line: 24 },
  table: { size: 14, line: 20 },
  label: { size: 12, line: 16 },
} as const satisfies Record<string, TypeStep>;

/** Deck type scale, pt: size / exact line spacing. At the 960x540 preview, 1 pt = 1 px. */
export const deckType = {
  hero: { size: 36, line: 42 }, // the deck title on the title slide
  title: { size: 28, line: 34 }, // action titles, two lines at most
  kpi: { size: 40, line: 44 }, // KPI figures
  kpiUnit: { size: 22, line: 44 }, // " RON" after a KPI figure
  claim: { size: 18, line: 25 }, // executive summary takeaways
  body: { size: 16, line: 22 },
  bodyMin: { size: 14, line: 19 }, // the floor for running text
  label: { size: 12, line: 16 }, // chart labels, table cells, captions
  strip: { size: 9, line: 11 }, // the provenance strip
} as const satisfies Record<string, TypeStep>;

// ---------------------------------------------------------------------------
// Space, shape, motion
// ---------------------------------------------------------------------------

export const space = {
  base: 4, // px
  columns: 12,
  gutter: 24, // px
  margin: 32, // px
} as const;

export const radius = { control: 2, panel: 0 } as const; // px; stations are circles

export const shadows = { menu: "0 8px 24px rgba(15,20,25,.12)" } as const; // only menus get a shadow

export const motion = {
  fast: 120, // ms
  base: 180,
  line: 240, // the line filling segment by segment
  easing: "cubic-bezier(0.2, 0, 0, 1)", // ease-out
} as const;

/** The 16:9 deck grid, in inches. */
export const deckGrid = {
  width: 13.333,
  height: 7.5,
  margin: 0.6,
  columns: 12,
  gutter: 0.2,
  /** Preview canvas: 960x540 px, so 1 in = 72 px and 1 pt = 1 px. */
  previewWidth: 960,
  previewHeight: 540,
  pxPerInch: 72,
} as const;

/** Station sizes on slides, in inches. */
export const deckStation = {
  line: 3, // pt
  lineUnreached: 1.75, // pt, dashed
  done: 0.2,
  current: 0.26,
  halo: 0.4,
  pending: 0.2,
  ring: 2, // pt
} as const;

/** Line widths on slides, in pt. */
export const deckStroke = {
  hairline: 0.75,
  focusSeries: 2.75,
  contextSeries: 1.75,
  axis: 0.75,
} as const;
