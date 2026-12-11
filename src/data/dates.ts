// ISO dates (YYYY-MM-DD) handled as UTC calendar days, and their Romanian names.

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

/** Every day from one date to another, both included. */
export function eachDay(fromIso: string, toIso: string): string[] {
  const out: string[] = [];
  for (let d = fromIso; d <= toIso; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 0 = Monday ... 6 = Sunday. */
export function weekday(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export const RO_MONTHS = [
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

const monthOf = (iso: string) => RO_MONTHS[Number(iso.slice(5, 7)) - 1]!;
const dayOf = (iso: string) => Number(iso.slice(8, 10));

/** "20 noiembrie" */
export function roDate(iso: string): string {
  return `${dayOf(iso)} ${monthOf(iso)}`;
}

/** "2–8 noiembrie", "28 octombrie–3 noiembrie", or one date when both ends are the same day. */
export function roRange(fromIso: string, toIso: string): string {
  if (fromIso === toIso) return roDate(fromIso);
  if (fromIso.slice(0, 7) === toIso.slice(0, 7)) return `${dayOf(fromIso)}–${dayOf(toIso)} ${monthOf(toIso)}`;
  return `${roDate(fromIso)}–${roDate(toIso)}`;
}

/** "noiembrie 2026" */
export function roMonthYear(iso: string): string {
  return `${monthOf(iso)} ${iso.slice(0, 4)}`;
}

/** "noiembrie" */
export function roMonth(iso: string): string {
  return monthOf(iso);
}
