// Status glyphs as inline SVG: shape and word always come with the colour.
// Verificat: filled disc with a check; De verificat: hollow ring; Blocat: square with a bar.

import type { ClaimStatus } from "../../shared/contract.js";
import { blockedBar, checkMark, colors, statusStyles } from "../theme.js";

export interface StatusGlyphProps {
  status: ClaimStatus;
  /** Size in px. */
  size?: number;
  /** Hide from screen readers when the word is already next to it. */
  decorative?: boolean;
}

export function StatusGlyph({ status, size = 16, decorative = false }: StatusGlyphProps) {
  const style = statusStyles[status];
  const a11y = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": style.label };
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" {...a11y} style={{ display: "block", flex: "none" }}>
      {status === "verified" && (
        <>
          <circle cx={8} cy={8} r={7.5} fill={style.solid} />
          <polyline
            points={checkMark.map(([x, y]) => `${x * 16},${y * 16}`).join(" ")}
            fill="none"
            stroke={colors.surface}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {status === "to_check" && <circle cx={8} cy={8} r={6.5} fill={colors.surface} stroke={style.solid} strokeWidth={2} />}
      {status === "blocked" && (
        <>
          <rect x={1} y={1} width={14} height={14} fill={style.solid} />
          <rect x={blockedBar.x * 16} y={blockedBar.y * 16} width={blockedBar.w * 16} height={blockedBar.h * 16} fill={colors.surface} />
        </>
      )}
    </svg>
  );
}
