// Small inline SVGs: the fonts lack arrows and status symbols (design.md, section 2).

import type { CheckStatus, ClaimStatus } from "../../../src/shared/contract";
import { StatusGlyph } from "../../../src/deck/preview/StatusGlyph";
import { statusStyles } from "../../../src/deck/theme";

export { StatusGlyph };

export const CHECK_TO_CLAIM: Record<CheckStatus, ClaimStatus> = { pass: "verified", confirm: "to_check", block: "blocked" };

export function CheckGlyph({ status, size = 16 }: { status: CheckStatus; size?: number }) {
  return <StatusGlyph status={CHECK_TO_CLAIM[status]} size={size} />;
}

/** Glyph plus word: status always comes as shape, word and colour. */
export function StatusWord({ status, size = 14 }: { status: ClaimStatus; size?: number }) {
  const s = statusStyles[status];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: s.text, fontWeight: 600 }}>
      <StatusGlyph status={status} size={size} decorative />
      {s.label}
    </span>
  );
}

export function Wordmark() {
  return (
    <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden style={{ display: "block" }}>
      <line x1="2" y1="7" x2="24" y2="7" stroke="#0F1419" strokeWidth="3" />
      <circle cx="4" cy="7" r="3.5" fill="#0F1419" />
      <circle cx="13" cy="7" r="3.5" fill="#0F1419" />
      <circle cx="22" cy="7" r="3.5" fill="#fff" stroke="#0F1419" strokeWidth="2" />
    </svg>
  );
}

export function Arrow({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden style={{ display: "block", flex: "none" }}>
      <path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="#5B6674" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A filled station on the route (ink), or the verified station (blue disc with a check). */
export function RouteStation({ verified = false, bad = false }: { verified?: boolean; bad?: boolean }) {
  if (bad) {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
        <rect x="5" y="5" width="18" height="18" fill="#C8331E" />
        <rect x="9" y="12.5" width="10" height="3" fill="#fff" />
      </svg>
    );
  }
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <circle cx="14" cy="14" r="10" fill={verified ? "#1B4FD1" : "#0F1419"} />
      {verified && <path d="M9.5 14.3l3 3 6-6.2" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** A 120 x 28 teal sparkline with an optional dashed reference line. */
export function Sparkline({ values, reference, min, max }: { values: number[]; reference?: number; min?: number; max?: number }) {
  const w = 120;
  const h = 28;
  const all = reference !== undefined ? [...values, reference] : values;
  const lo = min ?? Math.min(...all);
  const hi = max ?? Math.max(...all);
  const span = hi - lo || 1;
  const x = (i: number) => (values.length <= 1 ? w / 2 : (i / (values.length - 1)) * (w - 4) + 2);
  const y = (v: number) => h - 3 - ((v - lo) / span) * (h - 6);
  const d = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: "block" }}>
      {reference !== undefined && <line x1="0" x2={w} y1={y(reference)} y2={y(reference)} stroke="#7D8794" strokeWidth="1" strokeDasharray="3 3" />}
      {values.length > 1 && <path d={d} fill="none" stroke="#008E99" strokeWidth="2" strokeLinejoin="round" />}
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={values.length > 1 && i < values.length - 1 ? 0 : 2.5} fill="#008E99" />
      ))}
    </svg>
  );
}
