// One door to the models. Every real answer is recorded under the sha256 of the exact
// request body, in data/ai-cache/<hash>.json, so the eval, the tests and the public demo
// replay real answers without a key, and a replayed run is the run that was reviewed.
//
//   replay (default)  never calls the network; a missing recording is an error
//   live              calls OpenRouter for requests with no recording, and records them;
//                     with refresh, calls it for every request and records again

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EmptyAnswerError, FatalGatewayError, MissingRecordingError } from "./errors.js";
import { sha256, stableStringify } from "./hash.js";
import type { ModelSpec } from "./models.js";
import { buildRequestBody, callOpenRouter, type Completion } from "./openrouter.js";
import type { Prompt } from "./prompt.js";

export type Mode = "replay" | "live";

export interface NarrativeRequest {
  model: ModelSpec;
  prompt: Prompt;
}

export interface CallResult extends Completion {
  key: string;
  replayed: boolean;
}

export interface Gateway {
  /** "canned" answers come from a stand-in, never from a model, and say so. */
  readonly kind: "recorded" | "canned";
  has(req: NarrativeRequest): boolean;
  call(req: NarrativeRequest): Promise<CallResult>;
}

export interface Recording {
  v: 1;
  key: string;
  recordedAt: string;
  model: string;
  provider: string[];
  request: { systemSha256: string; userSha256: string; maxTokens: number; temperature: number | null };
  response: Completion;
}

export function requestKey(req: NarrativeRequest): string {
  return sha256(stableStringify({ v: 1, body: buildRequestBody(req.model, req.prompt) }));
}

export interface RecordingOptions {
  mode: Mode;
  cacheDir: string;
  /** Read only in live mode, only when a call is about to be made. */
  apiKey?: () => string | null;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  refresh?: boolean;
  now?: () => Date;
}

export class RecordingGateway implements Gateway {
  readonly kind = "recorded" as const;
  private key: string | null | undefined;

  constructor(private readonly o: RecordingOptions) {}

  pathFor(key: string): string {
    return join(this.o.cacheDir, `${key}.json`);
  }

  has(req: NarrativeRequest): boolean {
    return existsSync(this.pathFor(requestKey(req)));
  }

  async call(req: NarrativeRequest): Promise<CallResult> {
    const key = requestKey(req);
    const path = this.pathFor(key);
    if (existsSync(path) && !(this.o.mode === "live" && this.o.refresh)) {
      const rec = JSON.parse(readFileSync(path, "utf8")) as Recording;
      return { ...rec.response, key, replayed: true };
    }
    if (this.o.mode === "replay") {
      throw new MissingRecordingError(`no recorded answer from ${req.model.label} for this exact request (${key.slice(0, 12)})`, key);
    }
    if (this.key === undefined) this.key = this.o.apiKey?.() ?? null;
    if (!this.key) throw new FatalGatewayError("No OPENROUTER_API_KEY: put it in .env (it wins over the shell's variable), or run in replay mode");
    const body = buildRequestBody(req.model, req.prompt);
    const response = await callOpenRouter(req.model, body, { apiKey: this.key, fetch: this.o.fetch, sleep: this.o.sleep });
    // Written only after a usable answer: a failed call leaves no file, so it is retried next time.
    const rec: Recording = {
      v: 1,
      key,
      recordedAt: (this.o.now?.() ?? new Date()).toISOString(),
      model: req.model.id,
      provider: [req.model.providerSlug],
      request: { systemSha256: sha256(req.prompt.system), userSha256: sha256(req.prompt.user), maxTokens: req.model.maxTokens, temperature: req.model.temperature },
      response,
    };
    mkdirSync(this.o.cacheDir, { recursive: true });
    writeFileSync(path, `${JSON.stringify(rec, null, 1)}\n`);
    return { ...response, key, replayed: false };
  }
}

export { EmptyAnswerError, FatalGatewayError, MissingRecordingError };
