// The two models the demo compares, as OpenRouter names them, with the endpoint each
// one is pinned to and its price. Endpoints and prices: docs/research/tech.md, section 1
// (OpenRouter's endpoint lists, read 2026-12-10).

export type ModelKey = "gemini" | "claude";

export interface ModelSpec {
  key: ModelKey;
  /** OpenRouter model id. */
  id: string;
  label: string;
  /** For the web app: who served the call. */
  provider: string;
  /** OpenRouter provider slug: the model maker's own endpoint, and only that one. */
  providerSlug: "google-vertex" | "anthropic";
  /**
   * Sampling temperature, or null when it must not be sent: the Claude 5.5 endpoints do
   * not list temperature, and with require_parameters a request carrying it matches no
   * endpoint at all.
   */
  temperature: number | null;
  /** USD per million tokens. */
  prices: { input: number; output: number };
  /** Generous: reasoning and the answer share this limit, and only used tokens are billed. */
  maxTokens: number;
}

export const MODELS: readonly ModelSpec[] = [
  {
    key: "gemini",
    id: "google/gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    provider: "Google Vertex AI, prin OpenRouter",
    providerSlug: "google-vertex",
    temperature: 0,
    prices: { input: 1.5, output: 7.5 },
    maxTokens: 16_000,
  },
  {
    key: "claude",
    id: "anthropic/claude-sonnet-5.5",
    label: "Claude Sonnet 5.5",
    provider: "Anthropic, prin OpenRouter",
    providerSlug: "anthropic",
    temperature: null,
    prices: { input: 2, output: 10 },
    maxTokens: 16_000,
  },
];

export function modelByKey(key: ModelKey): ModelSpec {
  const m = MODELS.find((x) => x.key === key);
  if (!m) throw new Error(`unknown model ${key}`);
  return m;
}

export function estimateCostUsd(m: ModelSpec, inputTokens: number, outputTokens: number): number {
  return (inputTokens * m.prices.input + outputTokens * m.prices.output) / 1_000_000;
}
