// The slide preview: the same Slide objects as the .pptx, laid out by the same engine and
// drawn as HTML on a 960 x 540 canvas that scales to the width of its container.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Deck, Fact, Series, Slide } from "../../shared/contract.js";
import { expandSlides, layoutSlide, slideName } from "../layout/index.js";
import type { SlideLayout } from "../layout/index.js";
import { colors, deckGrid } from "../theme.js";
import { SlideCanvas } from "./SlideCanvas.js";

/** Lays out a slide with its page number in the drawn deck (long "sources" slides are split). */
export function useSlideLayout(slide: Slide, deck: Deck, series: Series[], facts: Fact[]): SlideLayout {
  return useMemo(() => {
    const all = expandSlides(deck, facts);
    const i = all.findIndex((s) => s.id === slide.id);
    return layoutSlide(slide, { deck, series, facts, index: i >= 0 ? i + 1 : undefined, total: i >= 0 ? all.length : undefined });
  }, [slide, deck, series, facts]);
}

export interface SlidePreviewProps {
  slide: Slide;
  deck: Deck;
  series: Series[];
  facts: Fact[];
  /** "Arată proveniența": pins the fact references (F3...) on every number backed by a fact. */
  showProvenance?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** A 16:9 slide that fills its container's width. */
export function SlidePreview({ slide, deck, series, facts, showProvenance = false, className, style }: SlidePreviewProps) {
  const layout = useSlideLayout(slide, deck, series, facts);
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / deckGrid.previewWidth);
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={box}
      className={className}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: `${deckGrid.previewWidth} / ${deckGrid.previewHeight}`,
        overflow: "hidden",
        background: colors.surface,
        ...style,
      }}
    >
      {scale !== null && <SlideCanvas layout={layout} showProvenance={showProvenance} scale={scale} label={slideName(slide)} />}
    </div>
  );
}
