// The structured-output schema sent to both models, written by hand in the subset that
// Anthropic and Gemini both accept (docs/research/tech.md, "Schema limits"):
// additionalProperties false everywhere, every property required, string enums, nullable
// as a type array, no length or count constraints. Counts are checked in code instead
// (narrativeShapeIssues), and the answer is always re-validated with zod (V1).

import { Narrative } from "../shared/contract.js";

const factIds = {
  type: "array",
  items: { type: "string" },
  description: "Ids from the FACTS table whose numbers this text uses.",
} as const;

export const NARRATIVE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["deckTitle", "executiveSummary", "insights", "recommendations", "questionsForClient"],
  properties: {
    deckTitle: { type: "string", description: "Action title for the whole month, in Romanian, with no numbers." },
    executiveSummary: {
      type: "array",
      description: "3 or 4 takeaways.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "factIds"],
        properties: { text: { type: "string" }, factIds },
      },
    },
    insights: {
      type: "array",
      description: "4 to 6 insights, one slide each.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["actionTitle", "text", "factIds", "chartSeriesId", "hypothesis"],
        properties: {
          actionTitle: { type: "string", description: "One sentence under 15 words that states the conclusion." },
          text: { type: "string" },
          factIds,
          chartSeriesId: { type: ["string", "null"], description: "An id from the SERIES list, or null." },
          hypothesis: { type: ["string", "null"], description: "A possible cause the facts do not prove, phrased as something to check, or null." },
        },
      },
    },
    recommendations: {
      type: "array",
      description: "3 to 5 recommendations.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "factIds", "priority"],
        properties: { text: { type: "string" }, factIds, priority: { type: "string", enum: ["high", "medium", "low"] } },
      },
    },
    questionsForClient: { type: "array", description: "2 or 3 questions for the client, with no numbers.", items: { type: "string" } },
  },
} as const;

export type ParsedAnswer = { ok: true; narrative: Narrative } | { ok: false; error: string };

/**
 * The model's text to a Narrative. Enum casing is not guaranteed on every provider,
 * so "High" is read as "high" before zod decides.
 */
export function parseNarrative(content: string): ParsedAnswer {
  const raw = content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: `răspunsul nu este JSON (${raw.slice(0, 60)}...)` };
  }
  if (json && typeof json === "object" && Array.isArray((json as { recommendations?: unknown }).recommendations)) {
    for (const r of (json as { recommendations: { priority?: unknown }[] }).recommendations) {
      if (r && typeof r.priority === "string") r.priority = r.priority.toLowerCase();
    }
  }
  const parsed = Narrative.safeParse(json);
  if (parsed.success) return { ok: true, narrative: parsed.data };
  const issue = parsed.error.issues[0];
  return { ok: false, error: `${issue?.path.join(".") || "răspuns"}: ${issue?.message ?? "nu respectă schema"}` };
}
