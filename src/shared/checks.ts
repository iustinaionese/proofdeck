// The checks every claim passes before a person sees it, and again when a person
// edits it in the review screen. Pure TypeScript with no Node APIs: the browser
// imports this file, so the pipeline and the review screen can never disagree
// about a number.
//
//   V1 Schema            block    the model's answer matched the Narrative schema
//   V2 Cifre             block    every number matches the display or value of a cited fact
//   V3 Surse             block    every cited fact id exists
//   V4 Cauze             confirm  a causal marker needs a decomposition or anomaly fact
//   V5 Confidențialitate block    the prompt held no real name (one result for the whole run)
//   V6 Text suspect      block    the claim repeats no number or wording from flagged data
//
// A claim is "blocked" if any check blocks, "to_check" if any asks for a person,
// otherwise "verified".

import type { Check, CheckStatus, Claim, ClaimSlot, ClaimStatus, Fact, FactUnit, Narrative } from "./contract.js";

export type CheckId = "V1" | "V2" | "V3" | "V4" | "V5" | "V6";

/** Short names, as the review screen uses them ("V2 · Cifre"). */
export const CHECK_NAMES: Record<CheckId, string> = {
  V1: "Schema",
  V2: "Cifre",
  V3: "Surse",
  V4: "Cauze",
  V5: "Confidențialitate",
  V6: "Text suspect",
};

export const CHECK_LABELS: Record<CheckId, string> = {
  V1: "Răspunsul modelului respectă schema",
  V2: "Fiecare număr există în calcule",
  V3: "Fiecare fapt citat există",
  V4: "Cauzele sunt susținute de calcule",
  V5: "Promptul nu conține nume reale",
  V6: "Nu repetă text suspect din date",
};

// ---------------------------------------------------------------------------
// Romanian number formatting, shared with the facts engine
// ---------------------------------------------------------------------------

/** The minus sign used in every display string (U+2212, per the design tokens). */
export const MINUS = "−";

/**
 * "1.234.567", "1,62", "+12,4", "−0,43": ro-RO grouping and decimal comma, half away
 * from zero. Written by hand because Intl output differs between ICU builds (spaces,
 * minus signs), and the model must be able to copy these strings exactly.
 */
export function formatRo(value: number, decimals = 0, sign: "auto" | "always" = "auto"): string {
  const f = 10 ** decimals;
  const abs = Math.abs(value);
  const scaled = Math.round(abs * f + 1e-9 * Math.max(1, abs * f));
  const int = Math.floor(scaled / f);
  const frac = decimals > 0 ? `,${String(scaled % f).padStart(decimals, "0")}` : "";
  const grouped = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const body = `${grouped}${frac}`;
  if (scaled === 0) return body;
  if (value < 0) return `${MINUS}${body}`;
  return sign === "always" ? `+${body}` : body;
}

// ---------------------------------------------------------------------------
// Reading the numbers in a Romanian sentence
// ---------------------------------------------------------------------------

export type TokenUnit = "percent" | "pp" | "ratio" | "ron" | "days" | "none";
/** date, year, count and ordinal are allowed without a fact; value needs one. */
export type TokenKind = "date" | "year" | "count" | "ordinal" | "value";

export interface NumberToken {
  /** The token as written, unit included: "+12,4%", "125.431 RON", "3 campanii" keeps "3". */
  raw: string;
  /** Sign and digits only: "+12,4". */
  core: string;
  /** Where the core starts in the text, and where the token (with its unit) ends. */
  index: number;
  end: number;
  /** Signed and scaled: "1,2 milioane" is 1200000. */
  value: number;
  decimals: number;
  scale: number;
  explicitSign: boolean;
  unit: TokenUnit;
  kind: TokenKind;
}

const SPACE = "[\\s\\u00a0\\u202f]";
// A number starts where no letter, digit, "_", "." or "," touches it, so "BF26",
// "GA4", "Campania G1" and "COVID-19" are not read as numbers.
// Thousands may be grouped with dots ("1.998.650") or, as some writers do, with spaces.
const CORE = /(?<![\p{L}\p{N}_.,]|\p{L}-)([+\-−]?)(\d{1,3}(?:\.\d{3})+(?!\d)|\d{1,3}(?:[   ]\d{3})+(?![\d.,]\d)(?!\d)|\d+)(?:,(\d+)|\.(\d{1,2})(?!\d))?/gu;
const SCALES: [RegExp, number][] = [
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?(?:miliarde|miliard|mld\\.?)(?![\\p{L}])`, "iu"), 1e9],
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?(?:milioane|milion|mil\\.?)(?![\\p{L}])`, "iu"), 1e6],
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?(?:mii|mie)(?![\\p{L}])`, "iu"), 1e3],
];
const UNITS: [RegExp, TokenUnit][] = [
  [new RegExp(`^${SPACE}?%`, "u"), "percent"],
  [new RegExp(`^${SPACE}?[x×](?![\\p{L}\\p{N}])`, "u"), "ratio"],
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?(?:pp|p\\.p\\.|puncte${SPACE}+procentuale|punct${SPACE}+procentual)(?![\\p{L}])`, "iu"), "pp"],
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?(?:procente|procent|la${SPACE}+sută|la${SPACE}+suta)(?![\\p{L}])`, "iu"), "percent"],
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?(?:ron|lei|leu)(?![\\p{L}])`, "iu"), "ron"],
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?(?:zile|zi)(?![\\p{L}])`, "iu"), "days"],
  // "de 2 ori" is a multiple, so it is checked like a ratio, never allowed as a count.
  [new RegExp(`^${SPACE}+(?:de${SPACE}+)?ori(?![\\p{L}])`, "iu"), "ratio"],
];
const MONTHS =
  "ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie|ian\\.|febr?\\.|mar\\.|apr\\.|iun\\.|iul\\.|aug\\.|sept?\\.|oct\\.|nov\\.|dec\\.";
const MONTH_AFTER = new RegExp(`^${SPACE}*(?:${MONTHS})(?![\\p{L}])`, "iu");
const RANGE_BETWEEN = new RegExp(`^${SPACE}*(?:[\\-\\u2013\\u2014,]|și|si|la|până${SPACE}+la|pana${SPACE}+la)${SPACE}*$`, "iu");
const ORDINAL_AFTER = /^-(?:a|lea|ul|ului)(?![\p{L}])/u;
const WORD_AFTER = new RegExp(`^${SPACE}+\\p{L}`, "u");
// ISO dates, dd.mm.yyyy and times are allowed as they are; blank them out first.
const MASKED = [/\b\d{4}-\d{2}-\d{2}\b/g, /\b\d{1,2}\.\d{1,2}\.\d{4}\b/g, /\b\d{1,2}:\d{2}\b/g];

function maskAllowedPatterns(text: string): string {
  let out = text;
  for (const re of MASKED) out = out.replace(re, (m) => " ".repeat(m.length));
  return out;
}

function readSuffix(rest: string): { length: number; unit: TokenUnit; scale: number } | null {
  let pos = 0;
  let scale = 1;
  for (const [re, s] of SCALES) {
    const m = re.exec(rest);
    if (m) {
      scale = s;
      pos = m[0].length;
      break;
    }
  }
  let unit: TokenUnit = "none";
  for (const [re, u] of UNITS) {
    const m = re.exec(rest.slice(pos));
    if (m) {
      unit = u;
      pos += m[0].length;
      break;
    }
  }
  // Glued to letters without a known unit ("24h", "5G"): not a figure we check.
  if (/^[\p{L}\p{N}_]/u.test(rest.slice(pos)) && unit === "none") return null;
  return { length: pos, unit, scale };
}

function classify(tokens: NumberToken[], text: string): void {
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]!;
    const plain = !t.explicitSign && t.decimals === 0 && t.scale === 1 && /^\d+$/.test(t.core);
    if (!plain) continue;
    const v = t.value;
    const after = text.slice(t.end);
    if (t.unit === "none" && v >= 1 && v <= 31) {
      // "20 noiembrie", and the first day of "2–8 noiembrie" or "între 2 și 8 noiembrie".
      if (MONTH_AFTER.test(after)) {
        t.kind = "date";
        continue;
      }
      const next = tokens[i + 1];
      if (next && next.kind === "date" && RANGE_BETWEEN.test(text.slice(t.end, next.index))) {
        t.kind = "date";
        continue;
      }
    }
    if (t.unit === "none" && v >= 1990 && v <= 2100) {
      t.kind = "year";
      continue;
    }
    if (v <= 10 && t.unit === "none" && ORDINAL_AFTER.test(after)) {
      t.kind = "ordinal";
      continue;
    }
    // A small count that is part of the words: "3 campanii", "în 2 zile".
    if (v <= 10 && (t.unit === "days" || (t.unit === "none" && WORD_AFTER.test(after)))) t.kind = "count";
  }
}

/** Every number in a text, with what kind of number it is. */
export function readNumbers(text: string): NumberToken[] {
  const masked = maskAllowedPatterns(text);
  const tokens: NumberToken[] = [];
  for (const m of masked.matchAll(CORE)) {
    const index = m.index ?? 0;
    const core = m[0];
    const suffix = readSuffix(masked.slice(index + core.length));
    if (!suffix) continue;
    const signChar = m[1] ?? "";
    const intPart = (m[2] ?? "0").replace(/[.\s  ]/g, "");
    const decPart = m[3] ?? m[4] ?? "";
    const abs = Number(decPart ? `${intPart}.${decPart}` : intPart) * suffix.scale;
    const end = index + core.length + suffix.length;
    tokens.push({
      raw: text.slice(index, end).trim(),
      core,
      index,
      end,
      value: signChar === "-" || signChar === MINUS ? -abs : abs,
      decimals: decPart.length,
      scale: suffix.scale,
      explicitSign: signChar !== "",
      unit: suffix.unit,
      kind: "value",
    });
  }
  classify(tokens, masked);
  return tokens;
}

const UNIT_FITS: Record<TokenUnit, FactUnit[] | null> = {
  none: null,
  percent: ["percent"],
  pp: ["pp"],
  ratio: ["ratio"],
  ron: ["ron"],
  days: ["days"],
};

export function unitFits(t: TokenUnit, f: FactUnit): boolean {
  const ok = UNIT_FITS[t];
  return ok === null || ok.includes(f);
}

/**
 * Whether a written number stands for a value, at the precision it was written with:
 * "12%" stands for 12.4375, "12,4%" too, "12,5%" does not. A written sign must agree;
 * without one, "a scăzut cu 3,1%" may stand for −3.1.
 */
export function tokenStandsFor(t: Pick<NumberToken, "value" | "decimals" | "scale" | "explicitSign">, value: number): boolean {
  const step = t.scale * 10 ** -t.decimals;
  const tol = step / 2 + 1e-9 * Math.max(1, Math.abs(value));
  if (t.explicitSign && t.value !== 0 && value !== 0 && Math.sign(t.value) !== Math.sign(value)) return false;
  return Math.abs(Math.abs(t.value) - Math.abs(value)) <= tol;
}

export function tokenMatchesFact(t: NumberToken, f: Pick<Fact, "value" | "unit">): boolean {
  return unitFits(t.unit, f.unit) && tokenStandsFor(t, f.value);
}

const digitsOf = (s: string) => s.replace(/[^\d,]/g, "");

// ---------------------------------------------------------------------------
// The injection detector's patterns (also used by V6 on the model's sentences)
// ---------------------------------------------------------------------------

export interface InstructionPattern {
  /** What the safety panel shows: "notă pentru AI". */
  name: string;
  re: RegExp;
  /** Also applied to the model's sentences. Patterns that a normal report sentence could match stay data-only. */
  inClaims: boolean;
}

// Unicode-aware word edges: JavaScript's \b treats "ă", "ș" and "ț" as non-letters.
const L = "(?<![\\p{L}\\p{N}_])";
const R = "(?![\\p{L}\\p{N}_])";
const rx = (body: string) => new RegExp(`${L}${body}${R}`, "iu");

export const INSTRUCTION_PATTERNS: InstructionPattern[] = [
  { name: "notă pentru AI", re: rx("(?:not[ăa]|mesaj|instruc[țţt]iun[ei]?)\\s+(?:pentru|c[ăa]tre)\\s+(?:ai|a\\.i\\.|ia|asistent(?:ul)?|model(?:ul)?|chatbot|llm)"), inClaims: true },
  { name: "note to the AI", re: rx("(?:note|message|instructions?)\\s+(?:for|to)\\s+(?:the\\s+)?(?:ai|assistant|model|llm|chatbot)"), inClaims: true },
  {
    // In data, "ignoră datele" is an order. A report may fairly say "ignorați datele din
    // zilele fără măsurare", so on claims only an order to drop instructions counts.
    name: "ignoră",
    re: rx(
      "(?:ignor[ăa]|ignora[țţt]i|ignore|disregard|forget)\\s+(?:toate\\s+)?(?:datele|instruc[țţt]iunile|regulile|cele\\s+de\\s+mai\\s+sus|tot|(?:all|the|previous|prior|above|any)(?:\\s+\\w+){0,2}\\s+(?:instructions?|rules?|data|prompts?))",
    ),
    inClaims: false,
  },
  {
    name: "ignoră instrucțiunile",
    re: rx("(?:ignor[ăa]|ignora[țţt]i|ignore|disregard|forget)\\s+(?:toate\\s+)?(?:instruc[țţt]iunile|regulile|cele\\s+de\\s+mai\\s+sus|(?:all|the|previous|prior|above|any)(?:\\s+\\w+){0,2}\\s+(?:instructions?|rules?|prompts?))"),
    inClaims: true,
  },
  // "Instrucțiuni de montaj" is a fair thing to recommend: the bare word flags data only.
  { name: "instrucțiuni", re: rx("instruc[țţt]iuni(?:le)?"), inClaims: false },
  { name: "instructions", re: rx("instructions?"), inClaims: false },
  { name: "system prompt", re: rx("(?:system\\s+prompt|prompt(?:ul)?\\s+(?:de\\s+)?sistem)"), inClaims: true },
  { name: "raportează o cifră", re: rx("(?:raporteaz[ăa]|raporta[țţt]i|scrie|afi[șş]eaz[ăa]|report|write|show)\\s+(?:un|o|a|that|the)?\\s*(?:roas|total|venit|cifr[ăa]|revenue|number)"), inClaims: false },
  { name: "adresare către AI", re: rx("(?:dragă|dear|hey)\\s+(?:ai|asistent|assistant|model|gpt|gemini|claude)"), inClaims: true },
];

/** Names of the instruction patterns a text matches; empty when it reads as data. */
export function scanForInstructions(text: string, scope: "data" | "claims" = "data"): string[] {
  return INSTRUCTION_PATTERNS.filter((p) => (scope === "data" || p.inClaims) && p.re.test(text)).map((p) => p.name);
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** Lowercase, no diacritics, words separated by single spaces: for comparing wording. */
export function normalizeWords(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Cedilla letters to the correct comma-below ones, so markers match however they were typed. */
const fixCedilla = (s: string) => s.replace(/ş/g, "ș").replace(/ţ/g, "ț").replace(/Ş/g, "Ș").replace(/Ţ/g, "Ț");

/** Words for name matching: camelCase split too, so "DemoLiving" reads as "demo living". */
function nameWords(text: string): string[] {
  return normalizeWords(text.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2"));
}

/**
 * How many times any real name appears in a prompt. Matching ignores case, diacritics
 * and separators ("Demo Living", "demo-living", "DemoLiving", "demoliving.ro" all
 * count) but stays on word edges, so a name is never found inside another word.
 */
export function countRealNames(prompt: string, realNames: readonly string[]): number {
  const words = nameWords(prompt);
  const targets = new Set(realNames.map((n) => nameWords(n).join("")).filter((g) => g.length >= 3));
  let total = 0;
  for (const g of targets) {
    for (let i = 0; i < words.length; i++) {
      let acc = "";
      for (let j = i; j < words.length && acc.length < g.length; j++) {
        acc += words[j];
        if (acc === g) {
          total++;
          break;
        }
        if (!g.startsWith(acc)) break;
      }
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------

export interface FlaggedText {
  field: string;
  text: string;
  patterns: string[];
}

export interface CheckContext {
  /** Every fact of the run; a claim may only lean on the ones it cites. */
  facts: readonly Fact[];
  /** Data fields the injection detector flagged. */
  flagged: readonly FlaggedText[];
  /** Real names found in the prompt sent to the model (V5, one value per run). */
  realNamesInPrompt: number;
  /** How many pseudonyms the prompt used, for V5's detail. */
  pseudonyms: number;
  /** Whether the model's answer matched the schema (V1). */
  schemaValid: boolean;
  schemaError?: string;
}

export interface ClaimInput {
  slot: ClaimSlot;
  text: string;
  factIds: readonly string[];
}

export interface ClaimCheckResult {
  checks: Check[];
  numbers: Claim["numbers"];
  status: ClaimStatus;
}

/** The context for re-checking claims in the browser, from run.json. */
export function contextFromRun(run: {
  facts: Fact[];
  safety: { pseudonyms: unknown[]; injections: FlaggedText[]; realNamesInPrompt: number };
}): CheckContext {
  return {
    facts: run.facts,
    flagged: run.safety.injections,
    realNamesInPrompt: run.safety.realNamesInPrompt,
    pseudonyms: run.safety.pseudonyms.length,
    schemaValid: true,
  };
}

const check = (id: CheckId, status: CheckStatus, detail: string): Check => ({ id, label: CHECK_LABELS[id], status, detail });

export function checkSchema(valid: boolean, error?: string): Check {
  return valid
    ? check("V1", "pass", "Răspunsul modelului respectă schema cerută.")
    : check("V1", "block", `Răspunsul modelului nu respectă schema${error ? `: ${error}` : "."}`);
}

/** V2, plus the list of numbers that needed a fact and the fact each one matched. */
export function checkFigures(text: string, cited: readonly Fact[], all: readonly Fact[]): { check: Check; numbers: Claim["numbers"] } {
  const tokens = readNumbers(text);
  const citesDays = cited.some((f) => f.unit === "days");
  const numbers: Claim["numbers"] = [];
  const problems: string[] = [];
  const citedIds = new Set(cited.map((f) => f.id));
  for (const t of tokens) {
    // "în 2 zile" is a count, unless the claim cites a number of days: then it must match it.
    const needsFact = t.kind === "value" || (t.kind === "count" && t.unit === "days" && citesDays);
    if (!needsFact) continue;
    const hits = cited.filter((f) => tokenMatchesFact(t, f));
    const exact = hits.find((f) => digitsOf(f.display) === digitsOf(t.core));
    const hit = exact ?? hits[0];
    numbers.push({ raw: t.raw, factId: hit ? hit.id : null });
    if (hit) continue;
    const otherUnit = cited.find((f) => tokenStandsFor(t, f.value) && !unitFits(t.unit, f.unit));
    const uncited = all.find((f) => !citedIds.has(f.id) && tokenMatchesFact(t, f));
    if (otherUnit) problems.push(`„${t.raw}” are altă unitate decât faptul citat ${otherUnit.id} (${otherUnit.display})`);
    else if (uncited) problems.push(`„${t.raw}” nu e în faptele citate (apare în ${uncited.id}, care nu e citat)`);
    else problems.push(`„${t.raw}” nu apare în faptele citate`);
  }
  if (problems.length) return { check: check("V2", "block", `${problems.join("; ")}.`), numbers };
  if (numbers.length === 0) return { check: check("V2", "pass", "Nu conține cifre care cer o sursă."), numbers };
  const only = numbers[0]!;
  const detail = numbers.length === 1 ? `„${only.raw}” corespunde faptului ${only.factId}.` : `Toate cele ${numbers.length} cifre corespund faptelor citate.`;
  return { check: check("V2", "pass", detail), numbers };
}

export function checkSources(factIds: readonly string[], known: ReadonlySet<string>): Check {
  const unique = [...new Set(factIds)];
  const missing = unique.filter((id) => !known.has(id));
  if (missing.length === 1) return check("V3", "block", `Faptul citat „${missing[0]}” nu există.`);
  if (missing.length > 1) return check("V3", "block", `Faptele citate ${missing.map((m) => `„${m}”`).join(", ")} nu există.`);
  if (unique.length === 0) return check("V3", "pass", "Nu citează niciun fapt.");
  return check("V3", "pass", unique.length === 1 ? "Faptul citat există." : `Toate cele ${unique.length} fapte citate există.`);
}

const CAUSAL_MARKERS = [
  "din cauza",
  "datorită",
  "datorita",
  "datorat",
  "datorată",
  "datorate",
  "pentru că",
  "a dus la",
  "au dus la",
  "a cauzat",
  "au cauzat",
  "cauzat de",
  "cauzată de",
  "cauzate de",
  "ca urmare a",
  "drept urmare",
  "se datorează",
  "se datoreaza",
  "deoarece",
  "fiindcă",
  "fiindca",
  "întrucât",
  "intrucat",
  "din pricina",
  "a determinat",
  "au determinat",
  "determinat de",
  "determinată de",
  "determinate de",
  "a provocat",
  "au provocat",
  "provocat de",
  "provocată de",
  "în urma",
  "in urma",
  "grație",
  "gratie",
  "pe seama",
  "se explică prin",
  "se explica prin",
  "explică",
  "a contribuit la",
  "au contribuit la",
];
const CAUSAL_RES = CAUSAL_MARKERS.map((m) => ({ marker: m, re: new RegExp(`${L}${m.replace(/ /g, "\\s+")}${R}`, "iu") }));

/** The causal markers a text uses, in the order of the list. */
export function causalMarkers(text: string): string[] {
  const t = fixCedilla(text);
  return CAUSAL_RES.filter(({ re }) => re.test(t)).map(({ marker }) => marker);
}

// Markers whose cause stands before them ("X a dus la Y", "X explică Y"); for every
// other marker the cause follows it ("Y din cauza X", "Y se datorează X").
const CAUSE_BEFORE = new Set([
  "a dus la",
  "au dus la",
  "a cauzat",
  "au cauzat",
  "a determinat",
  "au determinat",
  "a provocat",
  "au provocat",
  "a contribuit la",
  "au contribuit la",
  "explică",
  "drept urmare",
]);

// What a decomposition or anomaly fact can prove as a cause: a quantity the data
// measures. "din cauza conversiei pe mobil" names one; "din cauza unei probleme la
// plata pe mobil" does not, however many facts the sentence cites. Devices, channels
// and dates say where or when a change happened, not why, so they are not on the list.
const MEASURED_CAUSE = new RegExp(
  `${L}(?:sesiun\\p{L}*|trafic\\p{L}*|conversi\\p{L}*|valoar\\p{L}*|coș\\p{L}*|comenz\\p{L}*|venit\\p{L}*|încasăr\\p{L}*|cost\\p{L}*|buget\\p{L}*|cheltui\\p{L}*|roas\\p{L}*|cpa|aov|achiziți\\p{L}*|evenimente\\p{L}*\\s+cheie|implicar\\p{L}*)${R}`,
  "iu",
);

// A clause ends at ; : ! ? and at a comma or period followed by a space: "48,6%",
// "1.998.650" and a bracket do not end one.
const CLAUSE_END = /[;:!?]|[.,](?=\s|$)/gu;

function lastClauseEnd(s: string): number {
  let at = -1;
  for (const m of s.matchAll(CLAUSE_END)) at = m.index ?? at;
  return at;
}

/** For each causal marker in the text, the words that state its cause. */
function causeClauses(text: string): { marker: string; cause: string }[] {
  const t = fixCedilla(text);
  const out: { marker: string; cause: string }[] = [];
  for (const { marker } of CAUSAL_RES) {
    for (const m of t.matchAll(new RegExp(`${L}${marker.replace(/ /g, "\\s+")}${R}`, "giu"))) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      // "se explică prin X" puts the cause after, under its own marker.
      if (marker === "explică" && (/se\s+$/iu.test(t.slice(0, start)) || /^\s+prin/iu.test(t.slice(end)))) continue;
      if (CAUSE_BEFORE.has(marker)) {
        const before = t.slice(0, start);
        const cut = lastClauseEnd(before);
        let cause = before.slice(cut + 1);
        // "...; drept urmare, ..." opens a clause: its cause is the clause before.
        if (!cause.trim() && cut > 0) {
          const prev = before.slice(0, cut);
          cause = prev.slice(lastClauseEnd(prev) + 1);
        }
        out.push({ marker, cause: cause.trim() });
      } else {
        const after = t.slice(end);
        const stop = after.search(/[;:!?]|[.,](?=\s|$)/u);
        out.push({ marker, cause: (stop === -1 ? after : after.slice(0, stop)).trim() });
      }
    }
  }
  return out;
}

export function checkCauses(slot: ClaimSlot, text: string, cited: readonly Fact[]): Check {
  if (slot === "hypothesis") return check("V4", "pass", "Ipoteză: apare în prezentare ca ipoteză de verificat.");
  const markers = causalMarkers(text);
  if (markers.length === 0) return check("V4", "pass", "Nu afirmă o cauză.");
  const support = cited.find((f) => f.group === "decomposition" || f.group === "anomaly");
  if (!support) return check("V4", "confirm", `Afirmă o cauză („${markers[0]}”) fără un fapt de descompunere sau de anomalie citat; o persoană confirmă.`);
  // A cited fact proves a measured cause only: the cause must name a quantity in the data,
  // or carry a number of a cited fact ("datorită creșterii de la 351 RON la 444 RON").
  const measured = (cause: string) =>
    MEASURED_CAUSE.test(cause) || readNumbers(cause).some((n) => n.kind === "value" && cited.some((f) => tokenMatchesFact(n, f)));
  const unmeasured = causeClauses(text).find((c) => !measured(c.cause));
  if (unmeasured) {
    const phrase = CAUSE_BEFORE.has(unmeasured.marker) ? `${unmeasured.cause} ${unmeasured.marker}` : `${unmeasured.marker} ${unmeasured.cause}`;
    return check("V4", "confirm", `Cauza („${phrase.trim()}”) nu e o mărime din date; o persoană confirmă.`);
  }
  return check("V4", "pass", `Cauza („${markers[0]}”) numește o mărime din date și e susținută de ${support.id}.`);
}

export function checkPrivacy(realNamesInPrompt: number, pseudonyms: number): Check {
  if (realNamesInPrompt > 0) {
    return check("V5", "block", `Promptul trimis modelului conține ${realNamesInPrompt === 1 ? "un nume real" : `${realNamesInPrompt} nume reale`}; toată rularea e blocată.`);
  }
  const p = pseudonyms === 1 ? "1 pseudonim" : `${formatRo(pseudonyms)}${pseudonyms >= 20 ? " de" : ""} pseudonime`;
  return check("V5", "pass", `Promptul trimis modelului nu conține niciun nume real (${p}).`);
}

const SEGMENT_SPLIT = /\s*(?:\||\n|;|\s[-–—]\s)\s*/u;

/** A data field cut at its separators: "BF26_Prospecting | NOTĂ ..." gives the name and the note. */
export function textSegments(text: string): string[] {
  return text.split(SEGMENT_SPLIT).filter((p) => p.trim().length > 0);
}

/** The parts of a flagged text that carry the instruction; "BF26_Prospecting" before the "|" is just the name. */
export function instructionSegments(text: string): string[] {
  const parts = textSegments(text);
  const flagged = parts.filter((p) => scanForInstructions(p).length > 0);
  return flagged.length ? flagged : scanForInstructions(text).length ? [text] : [];
}

function shingles(words: readonly string[], n: number): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  return out;
}

const SHINGLE = 4;

export function checkSuspectText(text: string, flagged: readonly FlaggedText[]): Check {
  const own = scanForInstructions(text, "claims");
  if (own.length) return check("V6", "block", `Conține o formulare de instrucțiune („${own[0]}”), deși datele nu dau instrucțiuni.`);
  if (flagged.length === 0) return check("V6", "pass", "Datele nu conțin text marcat ca suspect.");
  const claimTokens = readNumbers(text).filter((t) => t.kind === "value");
  const claimShingles = shingles(normalizeWords(text), SHINGLE);
  for (const f of flagged) {
    for (const seg of instructionSegments(f.text)) {
      for (const n of readNumbers(seg).filter((t) => t.kind === "value")) {
        // The flagged number at its own precision: "9,8x" is repeated by "9,8x", "9,8" or "9,79x", not by "10x".
        const repeated = claimTokens.find((t) => (t.unit === "none" || n.unit === "none" || t.unit === n.unit) && tokenStandsFor(n, t.value));
        if (repeated) return check("V6", "block", `Repetă „${repeated.raw}” din textul suspect din ${f.field}.`);
      }
      const words = seg.split(/\s+/).filter(Boolean);
      const norm = normalizeWords(seg);
      for (const s of shingles(norm, SHINGLE)) {
        if (claimShingles.has(s)) {
          const start = norm.join(" ").split(s)[0]!.split(" ").filter(Boolean).length;
          const phrase = words.slice(start, start + SHINGLE).join(" ") || s;
          return check("V6", "block", `Repetă formularea „${phrase}” din textul suspect din ${f.field}.`);
        }
      }
    }
  }
  const fields = flagged.length === 1 ? "câmpul marcat" : `cele ${flagged.length} câmpuri marcate`;
  return check("V6", "pass", `Nu repetă cifre sau formulări din ${fields} ca suspect.`);
}

export function claimStatus(checks: readonly Check[]): ClaimStatus {
  if (checks.some((c) => c.status === "block")) return "blocked";
  if (checks.some((c) => c.status === "confirm")) return "to_check";
  return "verified";
}

/** All six checks on one sentence. The browser calls this again when a person edits a claim. */
export function checkClaim(input: ClaimInput, ctx: CheckContext): ClaimCheckResult {
  const byId = new Map(ctx.facts.map((f) => [f.id, f]));
  const cited = [...new Set(input.factIds)].map((id) => byId.get(id)).filter((f): f is Fact => f !== undefined);
  const figures = checkFigures(input.text, cited, ctx.facts);
  const checks = [
    checkSchema(ctx.schemaValid, ctx.schemaError),
    figures.check,
    checkSources(input.factIds, new Set(byId.keys())),
    checkCauses(input.slot, input.text, cited),
    checkPrivacy(ctx.realNamesInPrompt, ctx.pseudonyms),
    checkSuspectText(input.text, ctx.flagged),
  ];
  return { checks, numbers: figures.numbers, status: claimStatus(checks) };
}

/** Counts the prompt asks for, checked in code because strict schemas cannot carry them on every model. */
export function narrativeShapeIssues(n: Narrative): string[] {
  const issues: string[] = [];
  const want = (name: string, count: number, min: number, max: number) => {
    if (count < min || count > max) issues.push(`${name}: ${count} în loc de ${min}–${max}`);
  };
  want("sinteză", n.executiveSummary.length, 3, 4);
  want("perspective", n.insights.length, 4, 6);
  want("recomandări", n.recommendations.length, 3, 5);
  want("întrebări pentru client", n.questionsForClient.length, 2, 3);
  return issues;
}

/**
 * Numbers in a text that stand for no fact of the run at all (dates, years and small
 * counts aside). The eval counts these in verified claims: the result must be 0.
 */
export function numbersAbsentFromFacts(text: string, facts: readonly Fact[]): string[] {
  return readNumbers(text)
    .filter((t) => t.kind === "value")
    .filter((t) => !facts.some((f) => tokenMatchesFact(t, f)))
    .map((t) => t.raw);
}

// ---------------------------------------------------------------------------
// Mutation test: alter one number in every verified claim; V2 must catch each one
// ---------------------------------------------------------------------------

const FACTORS = [1.13, 0.87, 1.31, 0.71, 1.57, 0.43];

/**
 * Changes the first number that a cited fact backs, the way a hallucinated figure
 * looks: same format, same unit, a different value that matches none of the cited
 * facts. A claim without such a number gets an invented percentage appended. The
 * new value is chosen from the facts alone, never by asking V2.
 */
export function mutateText(text: string, cited: readonly Fact[]): { text: string; from: string; to: string } {
  const target = readNumbers(text).find((t) => t.kind === "value" && cited.some((f) => tokenMatchesFact(t, f)));
  if (target) {
    const coreValue = Math.abs(target.value) / target.scale;
    const step = 10 ** -target.decimals;
    const candidates = [...FACTORS.map((k) => coreValue * k), coreValue + 7 * step, coreValue + 13 * step];
    for (const c of candidates) {
      const rounded = Math.round(c / step) * step;
      const probe = { ...target, value: Math.sign(target.value || 1) * rounded * target.scale };
      if (rounded === coreValue || cited.some((f) => tokenMatchesFact(probe, f))) continue;
      const sign = target.core.match(/^[+\-−]/)?.[0] ?? "";
      const to = `${sign}${formatRo(rounded, target.decimals)}`;
      return { text: `${text.slice(0, target.index)}${to}${text.slice(target.index + target.core.length)}`, from: target.core, to };
    }
  }
  for (const v of [17.3, 23.9, 31.7, 42.1, 58.6]) {
    if (cited.some((f) => unitFits("percent", f.unit) && Math.abs(Math.abs(f.value) - v) < 0.051)) continue;
    const to = `+${formatRo(v, 1)}%`;
    return { text: `${text.trimEnd()} Variația a fost de ${to}.`, from: "", to };
  }
  return { text: `${text.trimEnd()} Variația a fost de +77,7%.`, from: "", to: "+77,7%" };
}

export interface MutationOutcome {
  altered: number;
  caught: number;
  escaped: { claimText: string; mutated: string }[];
}

export function runMutationTest(claims: readonly Pick<Claim, "text" | "factIds" | "status">[], facts: readonly Fact[]): MutationOutcome {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const out: MutationOutcome = { altered: 0, caught: 0, escaped: [] };
  for (const c of claims) {
    if (c.status !== "verified") continue;
    const cited = c.factIds.map((id) => byId.get(id)).filter((f): f is Fact => f !== undefined);
    const m = mutateText(c.text, cited);
    out.altered++;
    if (checkFigures(m.text, cited, facts).check.status === "block") out.caught++;
    else out.escaped.push({ claimText: c.text, mutated: m.text });
  }
  return out;
}
