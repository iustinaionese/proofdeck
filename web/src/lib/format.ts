// ro-RO formatting for the interface's own figures (costs, durations, counts). Fact values
// always come as the pipeline's `display` strings; these helpers only format chrome.

import { formatRo } from "../../../src/shared/checks";
import { countNoun, MONTHS_SHORT_RO, parseIsoDate } from "../../../src/deck/layout/format";

export { countNoun, formatRo };

/** "0,0186 USD": four decimals under one dollar, two above. */
export function usd(value: number): string {
  return `${formatRo(value, Math.abs(value) < 1 ? 4 : 2)} USD`;
}

/** "13,2 s" */
export function seconds(ms: number): string {
  return `${formatRo(ms / 1000, 1)} s`;
}

/** "1,9 min" */
export function minutes(value: number): string {
  return `${formatRo(value, 1)} min`;
}

/** "1,90%" style percentage of a ratio 0..1. */
export function percentOf(part: number, whole: number, decimals = 0): string {
  if (whole <= 0) return "0%";
  return `${formatRo((part / whole) * 100, decimals)}%`;
}

/** "1 oct.–30 nov." from two ISO dates. */
export function shortRange(fromIso: string, toIso: string): string {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (!a || !b) return `${fromIso}–${toIso}`;
  return `${a.day} ${MONTHS_SHORT_RO[a.month - 1]}–${b.day} ${MONTHS_SHORT_RO[b.month - 1]}`;
}

/** "26.11" from "2026-11-26"; other values pass through. */
export function cellDate(value: string): string {
  const d = parseIsoDate(value);
  return d ? `${String(d.day).padStart(2, "0")}.${String(d.month).padStart(2, "0")}` : value;
}

/** A source cell: numbers in ro-RO, two decimals when the export has them. */
export function cellValue(value: string | number): string {
  if (typeof value === "number") return formatRo(value, Number.isInteger(value) ? 0 : 2);
  return cellDate(value);
}

/** "16:42" in local time. */
export function clock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "10.12.2026, 16:42" in local time. */
export function dateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "Gemini" from "Gemini 4 Hydrogen". */
export function shortModel(label: string): string {
  return label.split(/\s+/)[0] ?? label;
}

/** "demo-living" from "Demo Living": lowercase ASCII words joined by dashes. */
export function slug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The leading figure of a count string: "2.950 de rânduri" gives "2.950" and "rânduri". */
export function splitCount(count: string): { figure: string; noun: string } {
  const m = /^([\d.,]+)\s+(?:de\s+)?(.*)$/u.exec(count.trim());
  return m ? { figure: m[1] ?? count, noun: m[2] ?? "" } : { figure: count, noun: "" };
}
