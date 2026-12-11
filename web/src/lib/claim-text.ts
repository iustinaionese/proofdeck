// Where the numbers and the unproven cause sit in a claim's text, for the chips and the
// highlighter. Positions come from the same reader V2 uses (src/shared/checks.ts).

import { causalMarkers, checkFigures, readNumbers } from "../../../src/shared/checks";
import type { Fact } from "../../../src/shared/contract";

export interface Chip {
  start: number;
  end: number;
  raw: string;
  /** The fact the number matched, or null: V2 blocks it. */
  factId: string | null;
}

export function citedFacts(factIds: readonly string[], facts: readonly Fact[]): Fact[] {
  const byId = new Map(facts.map((f) => [f.id, f]));
  return [...new Set(factIds)].map((id) => byId.get(id)).filter((f): f is Fact => f !== undefined);
}

/** Every number that needs a fact, with the fact V2 matched it to. */
export function chipsOf(text: string, factIds: readonly string[], facts: readonly Fact[]): Chip[] {
  const cited = citedFacts(factIds, facts);
  const citesDays = cited.some((f) => f.unit === "days");
  const tokens = readNumbers(text).filter((t) => t.kind === "value" || (t.kind === "count" && t.unit === "days" && citesDays));
  const numbers = checkFigures(text, cited, facts).numbers;
  return tokens.map((t, i) => ({ start: t.index, end: t.end, raw: text.slice(t.index, t.end), factId: numbers[i]?.factId ?? null }));
}

const fixCedilla = (s: string) => s.replace(/ş/g, "ș").replace(/ţ/g, "ț").replace(/Ş/g, "Ș").replace(/Ţ/g, "Ț");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The clause that states a cause: from the comma before the marker (if close) to the next stop. */
export function causeRange(text: string): [number, number] | null {
  const markers = causalMarkers(text);
  if (markers.length === 0) return null;
  const t = fixCedilla(text);
  let at: number | null = null;
  for (const m of markers) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(m).replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}_])`, "iu");
    const hit = re.exec(t);
    if (hit && (at === null || hit.index < at)) at = hit.index;
  }
  if (at === null) return null;
  let start = at;
  const commas = [...t.slice(0, at).matchAll(/,\s+/g)];
  const last = commas[commas.length - 1];
  if (last && last.index !== undefined && at - (last.index + last[0].length) <= 24) start = last.index + last[0].length;
  const stop = /[.;!?](?=\s|$)/g;
  stop.lastIndex = at;
  const end = stop.exec(t);
  return [start, end ? end.index : t.length];
}

export interface TextPart {
  text: string;
  chip: number | null;
  cause: boolean;
}

/** The text cut at chip edges and at the cause's edges (snapped to whole chips). */
export function textParts(text: string, chips: readonly Chip[], cause: [number, number] | null): TextPart[] {
  let range = cause;
  if (range) {
    let [a, b] = range;
    for (const c of chips) {
      if (c.start < a && c.end > a) a = c.start;
      if (c.start < b && c.end > b) b = c.end;
    }
    range = [a, b];
  }
  const cuts = new Set<number>([0, text.length]);
  for (const c of chips) {
    cuts.add(c.start);
    cuts.add(c.end);
  }
  if (range) {
    cuts.add(range[0]);
    cuts.add(range[1]);
  }
  const points = [...cuts].filter((p) => p >= 0 && p <= text.length).sort((x, y) => x - y);
  const parts: TextPart[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (b <= a) continue;
    const chip = chips.findIndex((c) => c.start <= a && b <= c.end);
    const inCause = range !== null && range[0] <= a && b <= range[1];
    const prev = parts[parts.length - 1];
    if (prev && chip >= 0 && prev.chip === chip) {
      prev.text += text.slice(a, b);
      continue;
    }
    parts.push({ text: text.slice(a, b), chip: chip >= 0 ? chip : null, cause: inCause });
  }
  return parts;
}
