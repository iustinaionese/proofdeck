// Renderer 2: draws a SlideLayout (the same display list the .pptx renderer draws) as HTML
// text over one SVG layer, on a 960 x 540 px canvas where 1 in = 72 px and 1 pt = 1 px.

import type { CSSProperties, ReactNode } from "react";
import type { ChartElement, DeckElement, PlotModel, Run, SlideLayout, TextElement } from "../layout/index.js";
import { colors, deckGrid, deckStroke, fonts } from "../theme.js";

const PX = deckGrid.pxPerInch;
const px = (inches: number) => inches * PX;

/** PowerPoint's "dash" preset: dashes 4x and gaps 3x the line width. */
const dashArray = (width: number) => `${4 * width} ${3 * width}`;

function Pin({ refs }: { refs: string[] }) {
  return (
    <span
      aria-hidden
      style={{
        position: "absolute",
        left: "100%",
        top: 0,
        transform: "translate(-35%, -62%)",
        padding: "0 2px",
        borderRadius: 2,
        background: colors.verifiedTint,
        boxShadow: `0 0 0 1px ${colors.surface}`,
        color: colors.verifiedText,
        font: `700 8px/10px ${fonts.deckCss}`,
        whiteSpace: "nowrap",
        pointerEvents: "none",
        zIndex: 1,
      }}
    >
      {refs.join(" ")}
    </span>
  );
}

function RunSpan({ run, el, showProvenance }: { run: Run; el: TextElement; showProvenance: boolean }) {
  const style: CSSProperties = {
    fontWeight: (run.bold ?? el.bold) ? 700 : 400,
    color: run.color ?? el.color,
    fontSize: run.size ?? el.size,
  };
  if (run.highlight) {
    style.backgroundColor = run.highlight;
    style.boxDecorationBreak = "clone";
    style.WebkitBoxDecorationBreak = "clone";
  }
  const pins = showProvenance && run.factRefs && run.factRefs.length > 0;
  if (pins) {
    // The number keeps its place in the line; the pin floats at its top-right corner.
    style.position = "relative";
    style.textDecorationLine = "underline";
    style.textDecorationColor = colors.verified;
    style.textDecorationThickness = 2;
    style.textUnderlineOffset = 2;
  }
  return (
    <span style={style} title={run.factRefs?.join(", ")}>
      {run.text}
      {pins && run.factRefs ? <Pin refs={run.factRefs} /> : null}
    </span>
  );
}

function TextBox({ el, showProvenance }: { el: TextElement; showProvenance: boolean }) {
  const justify = el.valign === "middle" ? "center" : el.valign === "bottom" ? "flex-end" : "flex-start";
  return (
    <div
      data-role={el.role}
      style={{
        position: "absolute",
        left: px(el.x),
        top: px(el.y),
        width: px(el.w),
        height: px(el.h),
        display: "flex",
        flexDirection: "column",
        justifyContent: justify,
        fontSize: el.size,
        lineHeight: `${el.lineHeight}px`,
        color: el.color,
        fontWeight: el.bold ? 700 : 400,
        textAlign: el.align ?? "left",
        // "\n" starts a new line, as pptxgenjs does; other whitespace wraps normally.
        whiteSpace: "pre-line",
        overflowWrap: "break-word",
      }}
    >
      <div>
        {el.runs.map((run, i) => (
          <RunSpan key={i} run={run} el={el} showProvenance={showProvenance} />
        ))}
      </div>
    </div>
  );
}

function linePath(values: readonly number[], x: (i: number) => number, y: (v: number) => number): string {
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (!Number.isFinite(v)) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)} `;
    pen = true;
  });
  return d.trim();
}

/** The native part of a chart, drawn the way PowerPoint draws it (categories centred in bands). */
function Plot({ el }: { el: ChartElement }) {
  const p: PlotModel = el.plot;
  const [x0, y0, w, h] = [px(el.x), px(el.y), px(el.w), px(el.h)];
  const span = p.max - p.min || 1;
  const n = Math.max(1, p.categories.length);
  const parts: ReactNode[] = [];
  const zero = Math.min(Math.max(0, p.min), p.max);

  if (p.type === "bar" && p.barDir === "bar") {
    const band = h / n;
    const barH = band / (1 + p.gapWidth / 100);
    const X = (v: number) => x0 + (w * (v - p.min)) / span;
    const s = p.series[0];
    s?.values.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      const top = y0 + h - (i + 1) * band + (band - barH) / 2;
      const [a, b] = [X(zero), X(v)];
      parts.push(<rect key={`b${i}`} x={Math.min(a, b)} y={top} width={Math.abs(b - a)} height={barH} fill={p.pointColors?.[i] ?? s.color} />);
    });
    if (p.baseline) parts.push(<line key="base" x1={X(zero)} y1={y0} x2={X(zero)} y2={y0 + h} stroke={colors.control} strokeWidth={deckStroke.axis} />);
    return <g aria-label={p.altText}>{parts}</g>;
  }

  const Y = (v: number) => y0 + h * (1 - (v - p.min) / span);
  const band = w / n;
  const X = (i: number) => x0 + (i + 0.5) * band;
  if (p.step > 0) {
    for (let v = p.min, k = 0; v <= p.max + p.step / 2; v += p.step, k++) {
      parts.push(<line key={`g${k}`} x1={x0} y1={Y(v)} x2={x0 + w} y2={Y(v)} stroke={colors.rule} strokeWidth={deckStroke.hairline} />);
    }
  }
  if (p.type === "bar") {
    const barW = band / (1 + p.gapWidth / 100);
    const s = p.series[0];
    s?.values.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      const [a, b] = [Y(zero), Y(v)];
      parts.push(<rect key={`b${i}`} x={x0 + i * band + (band - barW) / 2} y={Math.min(a, b)} width={barW} height={Math.abs(b - a)} fill={p.pointColors?.[i] ?? s.color} />);
    });
  } else {
    p.series.forEach((s, k) => {
      parts.push(
        <path key={`s${k}`} d={linePath(s.values, X, Y)} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinejoin="round" strokeLinecap="butt" />,
      );
    });
  }
  if (p.baseline) parts.push(<line key="base" x1={x0} y1={Y(zero)} x2={x0 + w} y2={Y(zero)} stroke={colors.control} strokeWidth={deckStroke.axis} />);
  return <g aria-label={p.altText}>{parts}</g>;
}

function Shape({ el }: { el: Exclude<DeckElement, TextElement> }) {
  switch (el.kind) {
    case "line":
      return (
        <line
          x1={px(el.x1)}
          y1={px(el.y1)}
          x2={px(el.x2)}
          y2={px(el.y2)}
          stroke={el.color}
          strokeWidth={el.width}
          strokeDasharray={el.dash ? dashArray(el.width) : undefined}
        />
      );
    case "rect":
      return <rect x={px(el.x)} y={px(el.y)} width={px(el.w)} height={px(el.h)} fill={el.fill ?? "none"} stroke={el.stroke} strokeWidth={el.stroke ? el.strokeWidth : undefined} />;
    case "ellipse":
      return (
        <ellipse
          cx={px(el.x + el.w / 2)}
          cy={px(el.y + el.h / 2)}
          rx={px(el.w / 2)}
          ry={px(el.h / 2)}
          fill={el.fill ?? "none"}
          stroke={el.stroke}
          strokeWidth={el.stroke ? el.strokeWidth : undefined}
        />
      );
    case "path": {
      const points = el.points.map(([x, y]) => `${px(el.x + x).toFixed(2)},${px(el.y + y).toFixed(2)}`).join(" ");
      const common = { fill: el.fill ?? "none", stroke: el.stroke, strokeWidth: el.stroke ? el.strokeWidth : undefined };
      return el.closed ? <polygon points={points} {...common} /> : <polyline points={points} {...common} strokeLinejoin="round" />;
    }
    case "chart":
      return <Plot el={el} />;
  }
}

export interface SlideCanvasProps {
  layout: SlideLayout;
  /** Pins the fact references (F3...) on every number backed by a fact. */
  showProvenance?: boolean;
  /** CSS scale applied to the 960 x 540 canvas. */
  scale?: number;
  /** Accessible name of the slide. */
  label?: string;
}

/** The slide at its native 960 x 540 px, optionally scaled from its top-left corner. */
export function SlideCanvas({ layout, showProvenance = false, scale = 1, label }: SlideCanvasProps) {
  const shapes = layout.elements.filter((e): e is Exclude<DeckElement, TextElement> => e.kind !== "text");
  const texts = layout.elements.filter((e): e is TextElement => e.kind === "text");
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={label}
      data-slide-id={layout.slideId}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: deckGrid.previewWidth,
        height: deckGrid.previewHeight,
        transform: scale === 1 ? undefined : `scale(${scale})`,
        transformOrigin: "0 0",
        background: colors.surface,
        color: colors.ink,
        fontFamily: fonts.deckCss,
        fontKerning: "none",
        overflow: "hidden",
      }}
    >
      <svg
        width={deckGrid.previewWidth}
        height={deckGrid.previewHeight}
        viewBox={`0 0 ${deckGrid.previewWidth} ${deckGrid.previewHeight}`}
        style={{ position: "absolute", left: 0, top: 0 }}
        aria-hidden
      >
        {shapes.map((el, i) => (
          <Shape key={i} el={el} />
        ))}
      </svg>
      {texts.map((el, i) => (
        <TextBox key={i} el={el} showProvenance={showProvenance} />
      ))}
    </div>
  );
}
