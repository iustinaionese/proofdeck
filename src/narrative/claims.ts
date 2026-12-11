// Every sentence the model wrote becomes a claim, in deck order, and goes through V1-V6.
// Checks run on the model's own words (pseudonyms); the stored text has real names
// restored, because the person reviewing it, and the deck, use real names.

import { checkClaim, CHECK_LABELS, checkPrivacy, checkSchema, type CheckContext } from "../shared/checks.js";
import type { Claim, ClaimSlot, Narrative } from "../shared/contract.js";

export interface ClaimDraft {
  slot: ClaimSlot;
  slideId: string;
  text: string;
  factIds: string[];
}

/** Slide ids are stable names, not positions, so a dropped slide never renumbers the others. */
export function draftClaims(n: Narrative): ClaimDraft[] {
  const out: ClaimDraft[] = [{ slot: "deck_title", slideId: "title", text: n.deckTitle, factIds: [] }];
  for (const s of n.executiveSummary) out.push({ slot: "summary", slideId: "summary", text: s.text, factIds: s.factIds });
  n.insights.forEach((ins, i) => {
    const slideId = `insight-${i + 1}`;
    // Title, text and hypothesis share the insight's citations, as the prompt says.
    out.push({ slot: "insight_title", slideId, text: ins.actionTitle, factIds: ins.factIds });
    out.push({ slot: "insight_text", slideId, text: ins.text, factIds: ins.factIds });
    if (ins.hypothesis && ins.hypothesis.trim()) out.push({ slot: "hypothesis", slideId, text: ins.hypothesis, factIds: ins.factIds });
  });
  for (const r of n.recommendations) out.push({ slot: "recommendation", slideId: "recommendations", text: r.text, factIds: r.factIds });
  for (const q of n.questionsForClient) out.push({ slot: "question", slideId: "next", text: q, factIds: [] });
  return out.filter((c) => c.text.trim().length > 0);
}

const claimId = (i: number) => `A${String(i + 1).padStart(2, "0")}`;

export function checkClaims(drafts: readonly ClaimDraft[], ctx: CheckContext, restoreNames: (text: string) => string): Claim[] {
  return drafts.map((d, i) => {
    const r = checkClaim(d, ctx);
    return { id: claimId(i), slot: d.slot, slideId: d.slideId, text: restoreNames(d.text), factIds: [...d.factIds], numbers: r.numbers, checks: r.checks, status: r.status };
  });
}

/** When the answer cannot be read at all, one blocked claim says so, so the failure is visible in review. */
export function unreadableAnswerClaim(error: string, ctx: CheckContext): Claim {
  const pass = (id: "V2" | "V3" | "V4" | "V6") => ({ id, label: CHECK_LABELS[id], status: "pass" as const, detail: "Nu se aplică: răspunsul nu a putut fi citit." });
  return {
    id: claimId(0),
    slot: "deck_title",
    slideId: "title",
    text: "Răspunsul modelului nu a putut fi citit.",
    factIds: [],
    numbers: [],
    checks: [checkSchema(false, error), pass("V2"), pass("V3"), pass("V4"), checkPrivacy(ctx.realNamesInPrompt, ctx.pseudonyms), pass("V6")],
    status: "blocked",
  };
}
