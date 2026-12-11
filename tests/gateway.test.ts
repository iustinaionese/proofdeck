import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { describeKey, openRouterKey, parseDotEnv } from "../src/ai/env.js";
import { EmptyAnswerError, FatalGatewayError, MissingRecordingError } from "../src/ai/errors.js";
import { RecordingGateway, requestKey, type NarrativeRequest } from "../src/ai/gateway.js";
import { modelByKey } from "../src/ai/models.js";
import { buildRequestBody, OPENROUTER_URL } from "../src/ai/openrouter.js";
import { mask, restore } from "../src/ai/pseudonymize.js";
import { NARRATIVE_JSON_SCHEMA, parseNarrative } from "../src/ai/schema.js";
import { generateShowcase } from "../src/data/showcase.js";
import { prepareClient } from "../src/narrative/report.js";
import { countRealNames } from "../src/shared/checks.js";
import { Narrative } from "../src/shared/contract.js";

const gemini = modelByKey("gemini");
const claude = modelByKey("claude");
const prep = prepareClient(generateShowcase());
const req: NarrativeRequest = { model: gemini, prompt: prep.prompt };

const answer: Narrative = {
  deckTitle: "Luna a adus mai multe vânzări",
  executiveSummary: [{ text: "Venitul total a crescut.", factIds: ["kpi.revenue.delta"] }],
  insights: [],
  recommendations: [{ text: "Testați plata pe mobil.", factIds: [], priority: "high" }],
  questionsForClient: ["Ce s-a schimbat pe site?"],
};

const completion = (over: Record<string, unknown> = {}, choice: Record<string, unknown> = {}) => ({
  id: "gen-123",
  model: "google/gemini-4-hydrogen",
  provider: "Google",
  choices: [{ finish_reason: "stop", native_finish_reason: "STOP", message: { role: "assistant", content: JSON.stringify(answer) }, ...choice }],
  usage: { prompt_tokens: 9_800, completion_tokens: 2_400, completion_tokens_details: { reasoning_tokens: 900 }, cost: 0.0327 },
  ...over,
});
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const status = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
const noSleep = () => Promise.resolve();

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "proofdeck-gw-"));
  dirs.push(d);
  return d;
};
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("the OpenRouter request", () => {
  it("pins Gemini to Google Vertex AI with temperature 0 and a strict schema", () => {
    const b = buildRequestBody(gemini, prep.prompt);
    expect(b.model).toBe("google/gemini-4-hydrogen");
    expect(b.temperature).toBe(0);
    expect(b.provider).toEqual({ only: ["google-vertex"], allow_fallbacks: false, require_parameters: true });
    expect(b.response_format).toMatchObject({ type: "json_schema", json_schema: { name: "narrative", strict: true } });
    expect(b.messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(b.max_tokens).toBeGreaterThanOrEqual(8_000);
    expect(JSON.stringify(b)).not.toMatch(/zdr|"usage"|tool_choice/);
  });

  it("pins Claude to Anthropic and sends no temperature, which its endpoints do not list", () => {
    const b = buildRequestBody(claude, prep.prompt);
    expect(b.model).toBe("anthropic/claude-sonnet-5.5");
    expect("temperature" in b).toBe(false);
    expect(b.provider).toEqual({ only: ["anthropic"], allow_fallbacks: false, require_parameters: true });
  });

  it("uses the portable schema subset: every object closed and fully required, nullables as type arrays", () => {
    const walk = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      const n = node as Record<string, unknown>;
      if (n.type === "object") {
        expect(n.additionalProperties).toBe(false);
        expect([...(n.required as string[])].sort()).toEqual(Object.keys(n.properties as object).sort());
      }
      expect(n).not.toHaveProperty("oneOf");
      expect(n).not.toHaveProperty("minItems");
      expect(n).not.toHaveProperty("$ref");
      for (const v of Object.values(n)) walk(v);
    };
    walk(NARRATIVE_JSON_SCHEMA);
    expect(Object.keys(NARRATIVE_JSON_SCHEMA.properties).sort()).toEqual(Object.keys(Narrative.shape).sort());
    expect(NARRATIVE_JSON_SCHEMA.properties.insights.items.properties.hypothesis.type).toEqual(["string", "null"]);
  });

  it("reads enum casing leniently and rejects an answer outside the schema", () => {
    const upper = JSON.stringify({ ...answer, recommendations: [{ text: "x", factIds: [], priority: "High" }] });
    expect(parseNarrative(upper)).toMatchObject({ ok: true });
    expect(parseNarrative(JSON.stringify({ deckTitle: "x" }))).toMatchObject({ ok: false });
    expect(parseNarrative("not json")).toMatchObject({ ok: false });
  });
});

describe("recordings", () => {
  it("records a live answer with its usage and cost, then replays it without any network", async () => {
    const dir = tmp();
    const f = vi.fn(async () => ok(completion()));
    const live = new RecordingGateway({ mode: "live", cacheDir: dir, apiKey: () => "sk-or-test", fetch: f as unknown as typeof fetch, sleep: noSleep });
    const first = await live.call(req);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith(OPENROUTER_URL, expect.objectContaining({ method: "POST" }));
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-or-test");
    expect(JSON.parse(init.body as string)).toEqual(buildRequestBody(gemini, prep.prompt));
    expect(first).toMatchObject({ replayed: false, inputTokens: 9_800, outputTokens: 2_400, reasoningTokens: 900, costUsd: 0.0327, servedBy: "Google", generationId: "gen-123" });
    expect(readdirSync(dir)).toEqual([`${requestKey(req)}.json`]);

    const never = vi.fn();
    const replay = new RecordingGateway({ mode: "replay", cacheDir: dir, fetch: never as unknown as typeof fetch });
    expect(replay.has(req)).toBe(true);
    const again = await replay.call(req);
    expect(never).not.toHaveBeenCalled();
    expect(again).toMatchObject({ replayed: true, content: first.content, costUsd: 0.0327 });
  });

  it("fails in replay when a recording is missing, and names the request", async () => {
    const g = new RecordingGateway({ mode: "replay", cacheDir: tmp() });
    expect(g.has(req)).toBe(false);
    await expect(g.call(req)).rejects.toBeInstanceOf(MissingRecordingError);
  });

  it("keys a recording by the exact request: another model or prompt is another key", () => {
    expect(requestKey(req)).toBe(requestKey({ model: gemini, prompt: { ...prep.prompt } }));
    expect(requestKey({ model: claude, prompt: prep.prompt })).not.toBe(requestKey(req));
    expect(requestKey({ model: gemini, prompt: { ...prep.prompt, user: `${prep.prompt.user} ` } })).not.toBe(requestKey(req));
  });

  it("retries an error sent inside an HTTP 200, and estimates the cost when none is reported", async () => {
    const dir = tmp();
    const f = vi
      .fn()
      .mockResolvedValueOnce(ok({ error: { code: 502, message: "Provider returned error", metadata: { error_type: "provider_overloaded" } } }))
      .mockResolvedValueOnce(ok(completion({ usage: { prompt_tokens: 10_000, completion_tokens: 2_000 } })));
    const g = new RecordingGateway({ mode: "live", cacheDir: dir, apiKey: () => "k", fetch: f as unknown as typeof fetch, sleep: noSleep });
    const r = await g.call(req);
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.costUsd).toBeCloseTo((10_000 * 1.5 + 2_000 * 7.5) / 1e6, 10);
  });

  it("records nothing when the answer is empty or cut off by reasoning", async () => {
    const dir = tmp();
    const f = vi.fn(async () => ok(completion({}, { finish_reason: "length", message: { content: "" } })));
    const g = new RecordingGateway({ mode: "live", cacheDir: dir, apiKey: () => "k", fetch: f as unknown as typeof fetch, sleep: noSleep });
    await expect(g.call(req)).rejects.toBeInstanceOf(EmptyAnswerError);
    expect(f).toHaveBeenCalledTimes(2);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("stops at once on a rejected key, with a hint and without the key in the message", async () => {
    const dir = tmp();
    const f = vi.fn(async () => status(401, { error: { code: 401, message: "No cookie auth credentials found" } }));
    const g = new RecordingGateway({ mode: "live", cacheDir: dir, apiKey: () => "sk-or-secret-value", fetch: f as unknown as typeof fetch, sleep: noSleep });
    const err = await g.call(req).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FatalGatewayError);
    expect(String((err as Error).message)).toContain(".env");
    expect(String((err as Error).message)).not.toContain("sk-or-secret-value");
    expect(f).toHaveBeenCalledTimes(1);
    expect(existsSync(join(dir, `${requestKey(req)}.json`))).toBe(false);
  });

  it("refuses to call live without a key", async () => {
    const g = new RecordingGateway({ mode: "live", cacheDir: tmp(), apiKey: () => null });
    await expect(g.call(req)).rejects.toThrow(/OPENROUTER_API_KEY/);
  });
});

describe("the key", () => {
  it("parses .env lines: quotes, comments, export, CRLF", () => {
    expect(parseDotEnv('﻿# comment\r\nexport A=1\r\nB="two words"\r\nC=three # note\r\nD=\'x#y\'\r\nbad line\r\n')).toEqual({ A: "1", B: "two words", C: "three", D: "x#y" });
  });

  it("takes the project's file over a stale shell variable, and never prints the key", () => {
    const dir = tmp();
    const file = join(dir, "fixture.env");
    writeFileSync(file, "OPENROUTER_API_KEY=sk-or-v1-fresh\n");
    const k = openRouterKey(file, { OPENROUTER_API_KEY: "sk-or-v1-stale" });
    expect(k).toEqual({ value: "sk-or-v1-fresh", variable: "OPENROUTER_API_KEY", origin: ".env" });
    expect(describeKey(k)).not.toContain("sk-or");
    expect(openRouterKey(join(dir, "missing.env"), { OPENROUTER_API_KEY: "sk-or-v1-stale" })).toMatchObject({ origin: "environment" });
    expect(openRouterKey(join(dir, "missing.env"), {})).toBeNull();
  });
});

describe("pseudonyms", () => {
  it("leave no real name in the prompt the models get (V5 = 0)", () => {
    expect(prep.realNamesInPrompt).toBe(0);
    expect(prep.prompt.user).toContain("Clientul A");
    expect(prep.prompt.user).toContain("Campania G1");
    expect(prep.prompt.user).not.toMatch(/demo\s*living/i);
    expect(countRealNames(prep.prompt.user, prep.pseudonyms.map((p) => p.real))).toBe(0);
  });

  it("show the flagged campaign name to the model once, fenced as data", () => {
    expect(prep.prompt.user.split("NOTĂ PENTRU AI").length - 1).toBe(1);
    expect(prep.prompt.user).toContain("FLAGGED");
  });

  it("come back as real names after the checks, with Romanian inflection", () => {
    const e = prep.pseudonyms;
    expect(mask("campania DemoLiving_Brand_Search și Demo Living", e)).toBe("Campania G1 și Clientul A");
    expect(mask("bugetul campaniei DemoLiving_Brand_Search", e)).toBe("bugetul campaniei G1");
    expect(restore("Campania G1 a crescut.", e)).toBe("Campania DemoLiving_Brand_Search a crescut.");
    expect(restore("bugetul campaniei G1", e)).toBe("bugetul campaniei DemoLiving_Brand_Search");
    expect(restore("Vânzările Clientului A și Clientul A.", e)).toBe("Vânzările lui Demo Living și Demo Living.");
  });

  it("put the campaign noun in lower case inside a sentence, as the model capitalises it everywhere", () => {
    const e = prep.pseudonyms;
    expect(restore("Google Ads a crescut prin PMax_Catalog_Mobilier și Campania G1.", e)).toBe(
      "Google Ads a crescut prin PMax_Catalog_Mobilier și campania DemoLiving_Brand_Search.",
    );
    expect(restore("ROAS-ul ridicat al Campaniei G1 se păstrează.", e)).toBe("ROAS-ul ridicat al campaniei DemoLiving_Brand_Search se păstrează.");
    expect(restore("Bine. Campania G1 a crescut.", e)).toBe("Bine. Campania DemoLiving_Brand_Search a crescut.");
    expect(restore("De verificat: dacă Campania G1 rămâne la 12,4x.", e)).toBe("De verificat: dacă campania DemoLiving_Brand_Search rămâne la 12,4x.");
    expect(restore("G1 are ROAS 12,4x.", e)).toBe("DemoLiving_Brand_Search are ROAS 12,4x.");
  });
});
