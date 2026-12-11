// The slide layout engine shared by the .pptx renderer and the HTML preview.

export type { Align, ChartElement, DeckElement, EllipseElement, LineElement, PathElement, PlotModel, PlotSeries, RectElement, Run, SlideLayout, TextElement, VAlign } from "./elements.js";
export { expandSlides, layoutDeck, layoutSlide, slideClaimIds, slideName, worstClaimStatus } from "./slides.js";
export type { DeckContext } from "./slides.js";
export { layoutChart, monthNames, niceScale } from "./chart.js";
export type { Box, MonthNames } from "./chart.js";
export { capitalize, countNoun, dateRange, formatNumber, formatTick, formatValue, longDate, MINUS, refLabel, refList, shortDate } from "./format.js";
export { ellipsize, runLines, textWidth, wrap } from "./text.js";
