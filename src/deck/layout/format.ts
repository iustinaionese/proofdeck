// ro-RO formatting for what the renderers write themselves: chart labels, axis ticks,
// dates and fact references. Fact values on slides always come as `display` strings
// computed by the pipeline; this file only formats series values and chrome.

import type { FactUnit } from "../../shared/contract.js";

/** Negative numbers use the real minus sign, never a hyphen. */
export const MINUS = "−";

/** "1.234.567,8": dot thousands, comma decimals, "−" for negatives. */
export function formatNumber(value: number, decimals = 0, sign: "auto" | "always" = "auto"): string {
  if (!Number.isFinite(value)) return "";
  const fixed = Math.abs(value).toFixed(decimals);
  const [int = "0", frac] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const body = frac ? `${grouped},${frac}` : grouped;
  const isZero = Number(fixed) === 0;
  if (value < 0 && !isZero) return `${MINUS}${body}`;
  if (sign === "always" && !isZero) return `+${body}`;
  return body;
}

/** Decimals a chart label needs for a unit, given the size of the value. */
function labelDecimals(unit: FactUnit, value: number): number {
  const abs = Math.abs(value);
  switch (unit) {
    case "count":
    case "days":
      return 0;
    case "ron":
      return abs >= 100 ? 0 : 2;
    case "percent":
      return abs < 10 ? 2 : 1;
    case "pp":
      return 2;
    case "ratio":
      return 1;
  }
}

/** A series value as a chart label: "41.900", "325.400 RON", "1,62%", "7,9x". */
export function formatValue(value: number, unit: FactUnit, withUnit = true): string {
  const n = formatNumber(value, labelDecimals(unit, value));
  if (!withUnit) return n;
  switch (unit) {
    case "ron":
      return `${n} RON`;
    case "percent":
      return `${n}%`;
    case "pp":
      return `${n} pp`;
    case "ratio":
      return `${n}x`;
    default:
      return n;
  }
}

/** An axis tick: always a whole number, so no decimal separator ever appears on an axis. */
export function formatTick(value: number, unit: FactUnit): string {
  const n = formatNumber(Math.round(value), 0);
  if (unit === "percent") return `${n}%`;
  if (unit === "ratio") return `${n}x`;
  return n;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export const MONTHS_RO = [
  "ianuarie",
  "februarie",
  "martie",
  "aprilie",
  "mai",
  "iunie",
  "iulie",
  "august",
  "septembrie",
  "octombrie",
  "noiembrie",
  "decembrie",
] as const;

export const MONTHS_SHORT_RO = ["ian.", "feb.", "mar.", "apr.", "mai", "iun.", "iul.", "aug.", "sept.", "oct.", "nov.", "dec."] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { year: Number(m[1]), month, day: Number(m[3]) };
}

export function isIsoDate(text: string): boolean {
  return parseIsoDate(text) !== null;
}

/** "2026-11-06" → "6 nov." (labels that are not dates pass through). */
export function shortDate(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? `${d.day} ${MONTHS_SHORT_RO[d.month - 1]}` : iso;
}

/** "2026-11-06" → "6 noiembrie". */
export function longDate(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? `${d.day} ${MONTHS_RO[d.month - 1]}` : iso;
}

/** "1–30 nov. 2026", or "1 oct.–30 nov. 2026" across months. */
export function dateRange(fromIso: string, toIso: string): string {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (!a || !b) return `${fromIso}–${toIso}`;
  const mb = MONTHS_SHORT_RO[b.month - 1];
  if (a.year === b.year && a.month === b.month) return `${a.day}–${b.day} ${mb} ${b.year}`;
  const ma = MONTHS_SHORT_RO[a.month - 1];
  if (a.year === b.year) return `${a.day} ${ma}–${b.day} ${mb} ${b.year}`;
  return `${a.day} ${ma} ${a.year}–${b.day} ${mb} ${b.year}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("ro-RO") + text.slice(1);
}

// ---------------------------------------------------------------------------
// Fact references: footnote n on the sources slide is shown as "F{n}"
// ---------------------------------------------------------------------------

export function refLabel(n: number): string {
  return `F${n}`;
}

/** [3, 1, 2, 7] → "F1–F3, F7"; runs of three or more collapse. */
export function refList(ns: readonly number[]): string {
  const sorted = [...new Set(ns)].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === (sorted[j] ?? 0) + 1) j++;
    const first = sorted[i] ?? 0;
    const last = sorted[j] ?? 0;
    if (j - i >= 2) parts.push(`${refLabel(first)}–${refLabel(last)}`);
    else for (let k = i; k <= j; k++) parts.push(refLabel(sorted[k] ?? 0));
    i = j + 1;
  }
  return parts.join(", ");
}

/** Romanian puts "de" between a number and its noun from 20 on (except 101–119, 201–219...). */
export function countNoun(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const lastTwo = Math.abs(n) % 100;
  const de = Math.abs(n) >= 20 && (lastTwo === 0 || lastTwo >= 20);
  return `${formatNumber(n)} ${de ? "de " : ""}${many}`;
}
