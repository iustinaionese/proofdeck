// Public entry of the slide preview, for the web app.
// Iterate `expandSlides(deck, facts)` (not `deck.slides`): a long "sources" slide becomes
// several numbered pages, exactly as in the .pptx.

export { SlideCanvas } from "./SlideCanvas.js";
export type { SlideCanvasProps } from "./SlideCanvas.js";
export { SlidePreview, useSlideLayout } from "./SlidePreview.js";
export type { SlidePreviewProps } from "./SlidePreview.js";
export { SlideThumbnail, THUMBNAIL_WIDTH } from "./SlideThumbnail.js";
export type { SlideThumbnailProps } from "./SlideThumbnail.js";
export { StatusGlyph } from "./StatusGlyph.js";
export type { StatusGlyphProps } from "./StatusGlyph.js";
export { expandSlides, slideClaimIds, slideName, worstClaimStatus } from "../layout/index.js";
