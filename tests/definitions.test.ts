// The "i" texts are treated like metric definitions in code: every "i" in the web app has
// one, every one is used, every page has a heading with its line and its "i", every path
// points at code that exists, and no text breaks the writing rules (full sentences, no
// dashes, no "ca" or "că" before a hard c).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHECK_DEFINITIONS, SECTION_DEFINITIONS, TERM_DEFINITIONS, type SectionId } from "../src/shared/definitions.js";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(name) ? [p] : [];
  });
}

const web = files("web/src")
  .map((p) => readFileSync(p, "utf8"))
  .join("\n");
const used = new Set([...web.matchAll(/\bid="([a-z]+\.[a-z]+)"/g)].map((m) => m[1]!));
const withLine = new Set([...web.matchAll(/<(?:PageHead|PageBand|PanelHead|ColHead)\s+id="([a-z]+\.[a-z]+)"/g)].map((m) => m[1]!));
const entries = Object.entries(SECTION_DEFINITIONS);
const PAGES = ["flux", "verificare", "prezentare", "test", "adoptie", "despre"];

/** "ca" or "că" followed by a hard c sound (ca, co, cu, că, câ, cl, cr, che, chi, k, q). */
const CACOPHONY = /(?<!\p{L})(?:ca|că)\s+(?:c(?![eiéî])|k|q)/iu;

function styleProblems(text: string): string[] {
  const out: string[] = [];
  if (/—/.test(text)) out.push("em dash");
  if (/\s–\s/.test(text)) out.push("spaced en dash used as a dash");
  if (CACOPHONY.test(text)) out.push(`cacophony: ${CACOPHONY.exec(text)?.[0]}`);
  return out;
}

describe("definitions behind the i buttons", () => {
  it("cover every i in the interface", () => {
    expect([...used].filter((id) => !(id in SECTION_DEFINITIONS))).toEqual([]);
  });

  it("are all used somewhere in the interface", () => {
    expect(entries.map(([id]) => id).filter((id) => !used.has(id))).toEqual([]);
  });

  it("give every page a heading with its line and its i", () => {
    expect(PAGES.filter((p) => !withLine.has(`${p}.page`))).toEqual([]);
    for (const id of withLine) expect(SECTION_DEFINITIONS[id as SectionId].lede, id).toBeTruthy();
  });

  it("say what, how and why in full sentences", () => {
    for (const [id, d] of entries) {
      for (const text of [d.what, d.how, d.why]) {
        expect(text.length, id).toBeGreaterThan(20);
        expect(text, id).toMatch(/[.?!)…]”?$/u);
      }
    }
  });

  it("keep the writing rules, here and in the term and check definitions", () => {
    const texts = [
      ...entries.flatMap(([id, d]) => [d.title, d.lede ?? "", d.what, d.how, d.why].map((t) => [id, t] as const)),
      ...TERM_DEFINITIONS.map((d) => [d.term, d.text] as const),
      ...Object.entries(CHECK_DEFINITIONS),
    ];
    const problems = texts.flatMap(([id, t]) => styleProblems(t).map((p) => `${id}: ${p}`));
    expect(problems).toEqual([]);
  });

  it("point at code that exists", () => {
    for (const [id, d] of entries) {
      expect(d.source.length, id).toBeGreaterThan(0);
      for (const path of d.source) expect(existsSync(path), `${id}: ${path}`).toBe(true);
    }
  });

  it("catch a cacophony and let a soft c through", () => {
    expect(styleProblems("Arată ca o instrucțiune.")).toEqual([]);
    expect(styleProblems("Încadrat ca date, ca cel de sus.")).toEqual([]);
    expect(styleProblems("Lucrează ca consultant.")).toHaveLength(1);
    expect(styleProblems("Astfel ca KPI-urile să crească.")).toHaveLength(1);
  });
});
