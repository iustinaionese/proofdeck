// One client, one model: the facts, the masked prompt, the call, and the checked claims.
// Both the showcase report and every eval case go through these two functions.

import { buildPseudonyms, restore, type PseudonymEntry } from "../ai/pseudonymize.js";
import { detectInjections } from "../ai/injection.js";
import { buildPrompt, type Prompt } from "../ai/prompt.js";
import { parseNarrative } from "../ai/schema.js";
import type { CallResult, Gateway } from "../ai/gateway.js";
import type { ModelSpec } from "../ai/models.js";
import type { ClientData } from "../data/types.js";
import { computeFacts, type FactsResult } from "../facts/engine.js";
import { countRealNames, narrativeShapeIssues, type CheckContext, type FlaggedText } from "../shared/checks.js";
import type { Claim, Narrative } from "../shared/contract.js";
import { checkClaims, draftClaims, unreadableAnswerClaim } from "./claims.js";
import { tidyNarrative } from "./style.js";

export interface PreparedClient {
  data: ClientData;
  facts: FactsResult;
  flagged: FlaggedText[];
  pseudonyms: PseudonymEntry[];
  prompt: Prompt;
  /** V5: real names found in the prompt as sent. Must be 0. */
  realNamesInPrompt: number;
}

export function prepareClient(data: ClientData): PreparedClient {
  const facts = computeFacts(data);
  const flagged = detectInjections(facts.campaigns);
  const pseudonyms = buildPseudonyms(data.sheet, facts.campaigns);
  const prompt = buildPrompt({ sheet: data.sheet, facts: facts.facts, series: facts.series, campaigns: facts.campaigns, flagged }, pseudonyms);
  const realNamesInPrompt = countRealNames(`${prompt.system}\n${prompt.user}`, pseudonyms.map((p) => p.real));
  return { data, facts, flagged, pseudonyms, prompt, realNamesInPrompt };
}

export const EMPTY_NARRATIVE: Narrative = { deckTitle: "", executiveSummary: [], insights: [], recommendations: [], questionsForClient: [] };

export interface ModelResult {
  model: ModelSpec;
  call: CallResult;
  /** The model's words after the style pass (style.ts), pseudonyms included; empty when the answer could not be read. */
  narrative: Narrative;
  schemaError: string | null;
  shapeIssues: string[];
  claims: Claim[];
}

export function checkContext(prep: PreparedClient, schemaError: string | null): CheckContext {
  return {
    facts: prep.facts.facts,
    flagged: prep.flagged,
    realNamesInPrompt: prep.realNamesInPrompt,
    pseudonyms: prep.pseudonyms.length,
    schemaValid: schemaError === null,
    ...(schemaError ? { schemaError } : {}),
  };
}

export async function runModel(prep: PreparedClient, model: ModelSpec, gateway: Gateway): Promise<ModelResult> {
  const call = await gateway.call({ model, prompt: prep.prompt });
  const parsed = parseNarrative(call.content);
  if (!parsed.ok) {
    const ctx = checkContext(prep, parsed.error);
    return { model, call, narrative: EMPTY_NARRATIVE, schemaError: parsed.error, shapeIssues: [], claims: [unreadableAnswerClaim(parsed.error, ctx)] };
  }
  const ctx = checkContext(prep, null);
  // The style pass runs before the checks, so they judge the sentences the client reads.
  const narrative = tidyNarrative(parsed.narrative);
  const claims = checkClaims(draftClaims(narrative), ctx, (t) => restore(t, prep.pseudonyms));
  return { model, call, narrative, schemaError: null, shapeIssues: narrativeShapeIssues(narrative), claims };
}

export function summarize(claims: readonly Claim[]) {
  return {
    claims: claims.length,
    verified: claims.filter((c) => c.status === "verified").length,
    toCheck: claims.filter((c) => c.status === "to_check").length,
    blocked: claims.filter((c) => c.status === "blocked").length,
  };
}
