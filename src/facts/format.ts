// Display strings for facts, ro-RO: "125.431 RON", "1,62%", "+12,4%", "−0,43 pp", "3,4x".
// The model must copy them exactly, and V2 reads them back, so there is one formatter.

import { formatRo } from "../shared/checks.js";
import type { FactUnit } from "../shared/contract.js";

/** Romanian puts "de" between a number and its noun from 20 on, except 101-119, 201-219... */
export function needsDe(n: number): boolean {
  const abs = Math.abs(Math.round(n));
  const lastTwo = abs % 100;
  return abs >= 20 && (lastTwo === 0 || lastTwo >= 20);
}

/** "1 rând", "19 rânduri", "240 de rânduri", "1.316 rânduri". */
export function countNoun(n: number, one: string, many: string): string {
  if (Math.abs(n) === 1) return `1 ${one}`;
  return `${formatRo(n)} ${needsDe(n) ? "de " : ""}${many}`;
}

export type Shape = "level" | "change";

/** The display string of a value in its unit. Changes always carry a sign. */
export function display(value: number, unit: FactUnit, shape: Shape, decimals?: number): string {
  const sign = shape === "change" ? "always" : "auto";
  switch (unit) {
    case "count":
      return formatRo(value, decimals ?? 0, sign);
    case "ron":
      return `${formatRo(value, decimals ?? (Math.abs(value) >= 100 ? 0 : 2), sign)} RON`;
    case "percent":
      return `${formatRo(value, decimals ?? (shape === "change" ? 1 : Math.abs(value) < 10 ? 2 : 1), sign)}%`;
    case "pp":
      return `${formatRo(value, decimals ?? 2, "always")} pp`;
    case "ratio":
      return `${formatRo(value, decimals ?? 1, sign)}x`;
    case "days": {
      const n = Math.round(value);
      return n === 1 ? "1 zi" : `${formatRo(n)} ${needsDe(n) ? "de " : ""}zile`;
    }
  }
}

/** Values are kept in display units, rounded so run.json stays readable. */
export function storeValue(value: number, unit: FactUnit): number {
  if (unit === "count" || unit === "days") return Math.round(value);
  if (unit === "ron") return Math.round(value * 100) / 100;
  return Math.round(value * 10_000) / 10_000;
}
