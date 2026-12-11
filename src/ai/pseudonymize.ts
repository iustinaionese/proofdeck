// The client's name and brand-like campaign names never reach the model. Each one
// is replaced by a stable pseudonym ("Clientul A", "Campania G1"); the map stays on
// this machine, and real names come back only after the checks, because the deck
// goes to the real client.

import type { CampaignInfo } from "../data/campaigns.js";
import type { ClientSheet } from "../data/types.js";

export interface PseudonymEntry {
  real: string;
  pseudonym: string;
  kind: "client" | "campaign" | "brand";
}

export function buildPseudonyms(sheet: ClientSheet, campaigns: readonly CampaignInfo[]): PseudonymEntry[] {
  const out: PseudonymEntry[] = [{ real: sheet.name, pseudonym: sheet.pseudonym, kind: "client" }];
  for (const c of campaigns.filter((x) => x.brandLike)) {
    out.push({ real: c.name, pseudonym: c.pseudonym, kind: "campaign" });
    if (c.displayName !== c.name) out.push({ real: c.displayName, pseudonym: c.pseudonym, kind: "campaign" });
  }
  // Other spellings of the brand ("DemoLiving", "demoliving.ro"), wherever they appear.
  for (const b of sheet.brandVariants) out.push({ real: b, pseudonym: sheet.pseudonym, kind: "brand" });
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Real names to pseudonyms, longest first, so a campaign name goes before the brand
 * inside it. "campania DemoLiving_Brand_Search" becomes "Campania G1", not
 * "campania Campania G1"; "campaniei ..." keeps its inflected noun: "campaniei G1".
 */
export function mask(text: string, entries: readonly PseudonymEntry[]): string {
  let out = text;
  for (const e of [...entries].sort((a, b) => b.real.length - a.real.length)) {
    if (e.kind === "campaign") {
      const code = e.pseudonym.replace(/^Campania\s+/, "");
      out = out.replace(new RegExp(`(?:(?<![\\p{L}])(campania|campaniei)\\s+)?${escape(e.real)}`, "giu"), (_m, noun: string | undefined) =>
        noun && noun.toLowerCase() === "campaniei" ? `${noun} ${code}` : e.pseudonym,
      );
    } else out = out.replace(new RegExp(escape(e.real), "giu"), () => e.pseudonym);
  }
  return out;
}

/** True when the text before a position ends a sentence (or is empty), so the next word keeps its capital. */
const atSentenceStart = (before: string) => /^\s*$|[.!?]\s+$|\n\s*$/u.test(before);

/**
 * Pseudonyms back to real names, in the model's sentences. Romanian inflects the
 * noun, not the name: "Campania G1" and "campaniei G1" keep their noun and get the
 * real campaign name; "Clientul A" becomes the shop's name, "Clientului A" "lui ...".
 * The model treats "Campania G1" as a proper name and capitalises the noun anywhere;
 * once the real name is back, the noun is lower case inside a sentence:
 * "... și campania DemoLiving_Brand_Search".
 */
export function restore(text: string, entries: readonly PseudonymEntry[]): string {
  let out = text;
  const client = entries.find((e) => e.kind === "client");
  for (const e of entries.filter((x) => x.kind === "campaign")) {
    const code = e.pseudonym.replace(/^Campania\s+/, "");
    const pattern = new RegExp(`(?:(?<![\\p{L}])([Cc]ampania|[Cc]ampaniei)\\s+)?(?<![\\p{L}\\p{N}_.])${escape(code)}(?![\\p{L}\\p{N}_])`, "gu");
    out = out.replace(pattern, (_m: string, noun: string | undefined, offset: number, whole: string) => {
      if (!noun) return e.real;
      const word = atSentenceStart(whole.slice(0, offset)) ? noun[0]!.toUpperCase() + noun.slice(1) : noun.toLowerCase();
      return `${word} ${e.real}`;
    });
  }
  if (client) {
    const letter = client.pseudonym.replace(/^Clientul\s+/, "");
    out = out
      .replace(new RegExp(`\\b[Cc]lientului\\s+${escape(letter)}(?![\\p{L}\\p{N}_])`, "gu"), () => `lui ${client.real}`)
      .replace(new RegExp(`\\b[Cc]lientul\\s+${escape(letter)}(?![\\p{L}\\p{N}_])`, "gu"), () => client.real);
  }
  return out;
}
