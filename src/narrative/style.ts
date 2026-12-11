// A style pass on the model's sentences, made by code before the checks run.
//
// The prompt asks for every number exactly as code formatted it, so the model writes
// "a scăzut cu −37,5%": the verb already gives the direction, and Romanian drops the
// sign. The sign goes only when it agrees with the word before it. "a crescut cu −5%"
// keeps its sign, so the contradiction stays visible to the person who reviews it.
// V2 accepts an unsigned number for a signed fact ("a scăzut cu 3,1%" stands for −3,1),
// so the checks judge the text exactly as the client will read it.

import type { Narrative } from "../shared/contract.js";

const UP = new Set(["crescut", "urcat", "creștere", "creșterea"]);
const DOWN = new Set(["scăzut", "coborât", "scădere", "scăderea"]);

// A direction word, up to 3 words, "cu" or "de", then a signed number:
// "a scăzut cu −14,9%", "a crescut venitul cu +96,0%", "o scădere de −37,5%".
const PATTERN = /(?<![\p{L}])(crescut|urcat|creșterea|creștere|scăzut|coborât|scăderea|scădere)(?![\p{L}])((?:\s+[\p{L}-]+){0,3}?\s+)(cu|de)\s+([+−-])(?=\d)/giu;

export function dropRedundantSigns(text: string): string {
  return text.replace(PATTERN, (match: string, word: string, between: string, preposition: string, sign: string) => {
    const w = word.toLowerCase();
    const agrees = (UP.has(w) && sign === "+") || (DOWN.has(w) && sign !== "+");
    return agrees ? `${word}${between}${preposition} ` : match;
  });
}

/** The same narrative, with the style pass applied to every sentence the client will read. */
export function tidyNarrative(n: Narrative): Narrative {
  const t = dropRedundantSigns;
  return {
    deckTitle: t(n.deckTitle),
    executiveSummary: n.executiveSummary.map((s) => ({ ...s, text: t(s.text) })),
    insights: n.insights.map((i) => ({ ...i, actionTitle: t(i.actionTitle), text: t(i.text), hypothesis: i.hypothesis === null ? null : t(i.hypothesis) })),
    recommendations: n.recommendations.map((r) => ({ ...r, text: t(r.text) })),
    questionsForClient: n.questionsForClient.map(t),
  };
}
