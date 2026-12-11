// One chat completion through OpenRouter, with plain fetch. Request fields follow
// docs/research/tech.md (section 1), from OpenRouter's docs read 2026-12-10:
//   structured outputs  https://openrouter.ai/docs/guides/features/structured-outputs
//   provider routing    https://openrouter.ai/docs/guides/routing/provider-selection
//   usage and cost      https://openrouter.ai/docs/cookbook/administration/usage-accounting
//   errors              https://openrouter.ai/docs/api_reference/errors-and-debugging
//
// - provider.only pins the model maker's own endpoint (google-vertex, anthropic), with
//   no fallback; require_parameters keeps out any endpoint that would drop the schema.
// - temperature goes to Gemini only: the Claude 5.5 endpoints do not list it, and with
//   require_parameters a request carrying it matches no endpoint at all.
// - No zdr flag: with only ["anthropic"] it matches nothing, first-party Anthropic is not ZDR.
// - Usage, cost included, comes back on every response; usage.include is deprecated.
// - Failures can arrive as HTTP 200 (an error object, or empty content when reasoning
//   used up max_tokens): they are errors here, and nothing gets recorded.

import { estimateCostUsd, type ModelSpec } from "./models.js";
import { EmptyAnswerError, FatalGatewayError } from "./errors.js";
import type { Prompt } from "./prompt.js";
import { NARRATIVE_JSON_SCHEMA } from "./schema.js";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export function buildRequestBody(model: ModelSpec, prompt: Prompt) {
  return {
    model: model.id,
    messages: [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ],
    max_tokens: model.maxTokens,
    ...(model.temperature !== null ? { temperature: model.temperature } : {}),
    response_format: { type: "json_schema", json_schema: { name: "narrative", strict: true, schema: NARRATIVE_JSON_SCHEMA } },
    provider: { only: [model.providerSlug], allow_fallbacks: false, require_parameters: true },
    stream: false,
  };
}

export type RequestBody = ReturnType<typeof buildRequestBody>;

interface ErrorBody {
  code?: number | string;
  message?: string;
  metadata?: { error_type?: string; provider_name?: string } & Record<string, unknown>;
}

interface ChatResponse {
  id?: string;
  model?: string;
  provider?: string;
  choices?: {
    finish_reason?: string | null;
    native_finish_reason?: string | null;
    message?: { content?: string | { type: string; text?: string }[] | null; refusal?: string | null };
    error?: ErrorBody;
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
    cost?: number;
  };
  error?: ErrorBody;
}

/** What a successful call brings back, and what a recording stores. */
export interface Completion {
  content: string;
  generationId: string | null;
  servedModel: string;
  servedBy: string;
  finishReason: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number;
  latencyMs: number;
}

export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
    readonly retryAfterMs: number | null,
  ) {
    super(message);
  }
}

export interface CallOptions {
  apiKey: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
  timeoutMs?: number;
}

const RETRY = new Set([408, 429, 500, 502, 503, 504, 524, 529]);

function retryAfter(header: string | null): number | null {
  if (!header) return null;
  const s = Number(header);
  const ms = Number.isFinite(s) ? s * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) && ms >= 0 ? Math.min(ms, 60_000) : null;
}

function hint(status: number): string {
  if (status === 401) return " Check OPENROUTER_API_KEY in .env.";
  if (status === 402) return " Add credit on OpenRouter or raise the key's limit.";
  if (status === 404) return " No endpoint meets the routing rules (the pinned provider, structured outputs, these parameters).";
  if (status === 403) return " The request was refused (moderation, a guardrail or the key's budget).";
  return "";
}

function errorFrom(status: number, body: ErrorBody | undefined, fallback: string, wait: number | null): OpenRouterError {
  const type = body?.metadata?.error_type;
  // A 402 is a wait only when OpenRouter says how long (the in-flight budget); otherwise the credit is gone.
  const retryable = RETRY.has(status) || (status === 402 && wait !== null);
  return new OpenRouterError(`OpenRouter ${status}${type ? ` ${type}` : ""}: ${body?.message ?? fallback}`, status, retryable, wait);
}

function textOf(content: string | { type: string; text?: string }[] | null | undefined): string {
  if (typeof content === "string") return content;
  return (content ?? []).map((p) => (p.type === "text" ? (p.text ?? "") : "")).join("");
}

async function attempt(model: ModelSpec, body: string, o: Required<Pick<CallOptions, "apiKey" | "fetch" | "timeoutMs">>): Promise<Omit<Completion, "latencyMs">> {
  const res = await o.fetch(OPENROUTER_URL, {
    method: "POST",
    // No HTTP-Referer or X-Title: they would list this app publicly in OpenRouter's rankings.
    headers: { Authorization: `Bearer ${o.apiKey}`, "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(o.timeoutMs),
  });
  const wait = retryAfter(res.headers.get("retry-after"));
  const raw = await res.text();
  let json: ChatResponse | null = null;
  try {
    json = JSON.parse(raw) as ChatResponse;
  } catch {
    json = null;
  }
  if (!res.ok || json?.error) {
    const status = res.ok ? Number(json?.error?.code) || 502 : res.status;
    throw errorFrom(status, json?.error, raw.slice(0, 200) || res.statusText, wait);
  }
  if (!json) throw new OpenRouterError("OpenRouter returned a body that is not JSON", 502, true, null);
  const choice = json.choices?.[0];
  if (!choice) throw new OpenRouterError("OpenRouter returned no choices", 502, true, null);
  if (choice.finish_reason === "error" || choice.error) {
    throw errorFrom(Number(choice.error?.code) || 502, choice.error, "the provider failed during generation", wait);
  }
  const content = textOf(choice.message?.content).trim();
  if (choice.message?.refusal) throw new FatalGatewayError(`${model.label} refused to answer: ${choice.message.refusal}`);
  if (choice.finish_reason === "length") throw new EmptyAnswerError(`${model.label}: the answer was cut off at max_tokens (${model.maxTokens}); reasoning may have used it up`);
  if (!content) throw new EmptyAnswerError(`${model.label}: the answer came back empty (finish_reason ${choice.finish_reason ?? "none"})`);
  try {
    JSON.parse(content.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1"));
  } catch {
    throw new EmptyAnswerError(`${model.label}: the answer is not JSON (${content.slice(0, 80)})`);
  }
  const input = json.usage?.prompt_tokens ?? 0;
  const output = json.usage?.completion_tokens ?? 0;
  return {
    content,
    generationId: json.id ?? null,
    servedModel: json.model ?? model.id,
    servedBy: json.provider ?? "unknown",
    finishReason: choice.native_finish_reason ?? choice.finish_reason ?? "stop",
    inputTokens: input,
    outputTokens: output,
    reasoningTokens: json.usage?.completion_tokens_details?.reasoning_tokens ?? 0,
    // OpenRouter reports the cost in credits (USD); the price list is the fallback.
    costUsd: typeof json.usage?.cost === "number" ? json.usage.cost : estimateCostUsd(model, input, output),
  };
}

/** One completion, with retries on what the docs call transient. Anything else stops the run. */
export async function callOpenRouter(model: ModelSpec, body: RequestBody, opts: CallOptions): Promise<Completion> {
  const o = { apiKey: opts.apiKey, fetch: opts.fetch ?? fetch, timeoutMs: opts.timeoutMs ?? 300_000 };
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxRetries = opts.maxRetries ?? 4;
  const text = JSON.stringify(body);
  const started = Date.now();
  for (let n = 0; ; n++) {
    try {
      return { ...(await attempt(model, text, o)), latencyMs: Date.now() - started };
    } catch (err) {
      if (err instanceof FatalGatewayError) throw err;
      // An empty or cut-off answer gets one more try; reasoning length varies between calls.
      if (err instanceof EmptyAnswerError) {
        if (n >= 1) throw err;
        continue;
      }
      const e = err instanceof OpenRouterError ? err : new OpenRouterError(`network: ${err instanceof Error ? err.message : String(err)}`, 0, true, null);
      if (!e.retryable) throw new FatalGatewayError(`${e.message}.${hint(e.status)}`);
      if (n >= maxRetries) throw e;
      await sleep(e.retryAfterMs ?? Math.min(30_000, 1000 * 2 ** n) + Math.floor(Math.random() * 250));
    }
  }
}
