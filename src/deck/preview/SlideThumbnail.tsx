// A 168 px slide thumbnail with the worst status of the slide's claims as a station glyph.

import type { ClaimStatus, Deck, Fact, Series, Slide } from "../../shared/contract.js";
import { slideName, worstClaimStatus } from "../layout/index.js";
import { colors, deckGrid, statusStyles } from "../theme.js";
import { SlideCanvas } from "./SlideCanvas.js";
import { useSlideLayout } from "./SlidePreview.js";
import { StatusGlyph } from "./StatusGlyph.js";

export const THUMBNAIL_WIDTH = 168;

export interface SlideThumbnailProps {
  slide: Slide;
  deck: Deck;
  series: Series[];
  facts: Fact[];
  /** Status of every claim, by claim id; the slide shows its worst one. */
  claimStatuses: Readonly<Record<string, ClaimStatus>>;
  /** 1-based position, for the accessible name. */
  index?: number;
  selected?: boolean;
  /** Makes the thumbnail a button. */
  onClick?: () => void;
}

export function SlideThumbnail({ slide, deck, series, facts, claimStatuses, index, selected = false, onClick }: SlideThumbnailProps) {
  const layout = useSlideLayout(slide, deck, series, facts);
  const status = worstClaimStatus(slide, claimStatuses);
  const name = slideName(slide);
  const label = `${index !== undefined ? `Slide ${index}: ` : ""}${name}${status ? `. ${statusStyles[status].label}` : ""}`;
  const height = (THUMBNAIL_WIDTH * deckGrid.previewHeight) / deckGrid.previewWidth;
  const body = (
    <>
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }} aria-hidden>
        <SlideCanvas layout={layout} scale={THUMBNAIL_WIDTH / deckGrid.previewWidth} />
      </div>
      {status && (
        <span
          style={{ position: "absolute", top: 4, right: 4, padding: 2, borderRadius: "50%", background: colors.surface, lineHeight: 0 }}
          title={statusStyles[status].label}
        >
          <StatusGlyph status={status} size={14} decorative />
        </span>
      )}
    </>
  );
  const style = {
    position: "relative" as const,
    display: "block",
    width: THUMBNAIL_WIDTH,
    height,
    padding: 0,
    border: `1px solid ${colors.rule}`,
    outline: selected ? `2px solid ${colors.ink}` : "none",
    outlineOffset: 1,
    background: colors.surface,
    cursor: onClick ? "pointer" : "default",
    boxSizing: "content-box" as const,
  };
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={label} aria-current={selected ? "true" : undefined} style={style}>
      {body}
    </button>
  ) : (
    <div role="img" aria-label={label} style={style}>
      {body}
    </div>
  );
}
