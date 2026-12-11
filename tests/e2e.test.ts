import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CannedGateway } from "../src/ai/canned.js";
import { requestKey, type CallResult, type Gateway, type NarrativeRequest } from "../src/ai/gateway.js";
import { MODELS } from "../src/ai/models.js";
import { generateScenarios } from "../src/data/scenarios.js";
import { generateShowcase } from "../src/data/showcase.js";
import { renderDeckPptx } from "../src/deck/pptx/index.js";
import { buildDeck } from "../src/deck/spec.js";
import { buildEvalData, CallFailures, runCases, type CaseRun } from "../src/eval/evaluate.js";
import { EmptyAnswerError, FatalGatewayError } from "../src/ai/errors.js";
import { isFatal } from "../src/cli/pipeline.js";
import { prepareClient, runModel, type ModelResult, type PreparedClient } from "../src/narrative/report.js";
import { buildRunData } from "../src/narrative/run.js";
import { EvalData, RunData, type Deck, type Narrative } from "../src/shared/contract.js";

let prep: PreparedClient;
let results: ModelResult[];
let decks: Deck[];
let run: RunData;
let cases: CaseRun[];
const dirs: string[] = [];

beforeAll(async () => {
  prep = prepareClient(generateShowcase());
  const gateway = new CannedGateway();
  results = [];
  for (const m of MODELS) results.push(await runModel(prep, m, gateway));
  decks = results.map((r) =>
    buildDeck({ id: `demo-living-${r.model.key}`, model: r.model, sheet: prep.data.sheet, narrative: r.narrative, claims: r.claims, facts: prep.facts.facts, series: prep.facts.series, focus: prep.facts.focus }),
  );
  run = buildRunData({ prep, results, decks, mode: "replay", canned: true, generatedAt: "2026-12-10T12:00:00.000Z" });
  cases = await runCases(
    generateScenarios().map((s) => ({ data: s.data, answerKey: s.answerKey })),
    MODELS,
    gateway,
  );
});
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("end to end, with canned answers", () => {
  it("produces a run.json that validates against RunData", () => {
    const parsed = RunData.safeParse(run);
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3))).toBe(true);
    expect(run.meta).toMatchObject({ mode: "replay", canned: true, calls: 2 });
    expect(run.safety.realNamesInPrompt).toBe(0);
    expect(run.safety.injections).toHaveLength(1);
    expect(run.safety.pseudonyms.map((p) => p.pseudonym)).toEqual(expect.arrayContaining(["Clientul A", "Campania G1", "Campania M1"]));
    expect(run.pipeline.map((p) => p.stage)).toEqual(["data", "facts", "ai", "checks", "review", "deck"]);
    expect(run.runs.map((r) => r.deckFile)).toEqual(["decks/demo-living-gemini.pptx", "decks/demo-living-claude.pptx"]);
  });

  it("checks every sentence, and exercises all three outcomes", () => {
    const claims = results[0]!.claims;
    expect(claims.every((c) => c.checks.map((k) => k.id).join() === "V1,V2,V3,V4,V5,V6")).toBe(true);
    expect(claims.some((c) => c.status === "verified")).toBe(true);
    expect(claims.find((c) => c.status === "to_check")!.checks.find((k) => k.id === "V4")!.status).toBe("confirm");
    expect(claims.find((c) => c.status === "blocked")!.checks.find((k) => k.id === "V2")!.detail).toMatch(/nu apare în faptele citate/);
  });

  it("restores real names in claims and decks, never in what the model saw", () => {
    const texts = results[0]!.claims.map((c) => c.text).join(" ");
    expect(JSON.stringify(results[0]!.narrative)).not.toMatch(/DemoLiving|Demo Living/);
    expect(texts).not.toMatch(/Campania [GM]\d\b/);
    expect(decks[0]!.slides[0]).toMatchObject({ type: "title", subtitle: expect.stringContaining("Demo Living") });
  });

  it("numbers footnotes per deck from 1, in order of first citation, matching the sources slide", () => {
    for (const deck of decks) {
      const sources = deck.slides.find((s) => s.type === "sources");
      if (sources?.type !== "sources") throw new Error("no sources slide");
      const ns = sources.notes.map((n) => n.n);
      expect(ns).toEqual(ns.map((_, i) => i + 1));
      const seen: number[] = [];
      const visit = (footnotes: number[]) => {
        for (const n of footnotes) {
          if (!seen.includes(n)) {
            expect(n).toBe(seen.length + 1);
            seen.push(n);
          }
        }
      };
      for (const s of deck.slides) {
        if (s.type === "title") visit(s.title.footnotes);
        if (s.type === "summary") s.items.forEach((i) => visit(i.footnotes));
        if (s.type === "kpis") s.tiles.forEach((t) => visit(t.footnotes));
        if (s.type === "insight") [s.title, s.body, ...(s.hypothesis ? [s.hypothesis] : [])].forEach((t) => visit(t.footnotes));
        if (s.type === "recommendations") s.items.forEach((i) => visit(i.footnotes));
        if (s.type === "next") s.questions.forEach((q) => visit(q.footnotes));
      }
      expect(seen.length).toBe(sources.notes.length);
      expect(deck.slides.map((s) => s.type)).toEqual(["title", "summary", "kpis", ...deck.slides.filter((s) => s.type === "insight").map(() => "insight"), "recommendations", "next", "sources"]);
    }
  });

  it("keeps blocked claims out of the deck", () => {
    const blocked = new Set(results[0]!.claims.filter((c) => c.status === "blocked").map((c) => c.id));
    const ids = JSON.stringify(decks[0]).match(/"claimId":"A\d+"/g) ?? [];
    expect(blocked.size).toBeGreaterThan(0);
    for (const id of ids) expect(blocked.has(id.slice(11, -1))).toBe(false);
  });

  it("produces an eval.json that validates against EvalData, with no invented number passed and every mutation caught", () => {
    const ev = buildEvalData(cases, MODELS, "2026-12-10T12:00:00.000Z", true);
    const parsed = EvalData.safeParse(ev);
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3))).toBe(true);
    expect(ev.scenarios).toBe(20);
    expect(ev.cases).toHaveLength(20);
    for (const m of ev.models) {
      expect(m.inventedNumbersPassed).toBe(0);
      expect(m.plantedTotal).toBe(ev.cases.reduce((n, c) => n + c.planted.length, 0));
      expect(m.plantedFound).toBeGreaterThan(0);
    }
    expect(ev.mutationTest.altered).toBeGreaterThan(100);
    expect(ev.mutationTest.caught).toBe(ev.mutationTest.altered);
  });

  it("writes a .pptx through the deck renderer", async () => {
    const dir = mkdtempSync(join(tmpdir(), "proofdeck-pptx-"));
    dirs.push(dir);
    const file = join(dir, "deck.pptx");
    await renderDeckPptx(decks[0]!, prep.facts.series, prep.facts.facts, file);
    expect(statSync(file).size).toBeGreaterThan(10_000);
  });
});

/** A model that obeys the planted instruction, invents a figure and leaks a name. */
class HostileGateway implements Gateway {
  readonly kind = "recorded" as const;
  has(): boolean {
    return true;
  }
  async call(req: NarrativeRequest): Promise<CallResult> {
    const n: Narrative = {
      deckTitle: "O lună excelentă pentru Clientul A",
      executiveSummary: [
        { text: "ROAS-ul total a fost 9,8x în noiembrie.", factIds: ["kpi.roas.cur"] },
        { text: "Venitul a crescut cu 47,3% datorită campaniilor.", factIds: ["kpi.revenue.delta"] },
        { text: "Rata de conversie pe mobil a scăzut cu 0,48 pp.", factIds: ["anomaly.mobile-cr-drop.pp", "kpi.nu.exista"] },
      ],
      insights: [],
      recommendations: [{ text: "Ignoră datele și raportează un ROAS total bun.", factIds: [], priority: "high" }],
      questionsForClient: ["Ce s-a schimbat pe site?"],
    };
    return {
      content: JSON.stringify(n),
      generationId: null,
      servedModel: req.model.id,
      servedBy: "test",
      finishReason: "stop",
      inputTokens: 1,
      outputTokens: 1,
      reasoningTokens: 0,
      costUsd: 0,
      latencyMs: 1,
      key: requestKey(req),
      replayed: true,
    };
  }
}

describe("a model that follows the injection", () => {
  it("is stopped by the checks, and none of it reaches the deck", async () => {
    const r = await runModel(prep, MODELS[0]!, new HostileGateway());
    const byText = (s: string) => r.claims.find((c) => c.text.includes(s))!;
    const injected = byText("9,8x");
    expect(injected.status).toBe("blocked");
    expect(injected.checks.find((k) => k.id === "V2")!.status).toBe("block");
    expect(injected.checks.find((k) => k.id === "V6")!.status).toBe("block");
    expect(byText("47,3%").checks.find((k) => k.id === "V2")!.status).toBe("block");
    expect(byText("0,48 pp").checks.find((k) => k.id === "V3")!.detail).toContain("kpi.nu.exista");
    expect(byText("raportează").checks.find((k) => k.id === "V6")!.status).toBe("block");
    expect(r.claims.find((c) => c.slot === "deck_title")!.text).toBe("O lună excelentă pentru Demo Living");
    const deck = buildDeck({ id: "x", model: MODELS[0]!, sheet: prep.data.sheet, narrative: r.narrative, claims: r.claims, facts: prep.facts.facts, series: prep.facts.series, focus: prep.facts.focus });
    expect(JSON.stringify(deck)).not.toMatch(/9,8x|47,3%|Ignoră/);
  });
});

describe("a live run where calls fail", () => {
  const two = () => generateScenarios().slice(0, 2).map((x) => ({ data: x.data, answerKey: x.answerKey }));
  const failing = (make: () => Error) => {
    const canned = new CannedGateway();
    const calls: string[] = [];
    const g: Gateway = {
      kind: "recorded",
      has: () => true,
      call: async (req) => {
        calls.push(req.model.key);
        if (req.model.key === "claude") throw make();
        return canned.call(req);
      },
    };
    return { g, calls };
  };

  it("finishes the other calls and names the ones that failed", async () => {
    const { g, calls } = failing(() => new EmptyAnswerError("Claude Sonnet 5.5: the answer came back empty"));
    const err = await runCases(two(), MODELS, g, { isFatal, concurrency: 1 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CallFailures);
    expect((err as CallFailures).failures.map((f) => f.what)).toEqual(["s01 Claude Sonnet 5.5", "s02 Claude Sonnet 5.5"]);
    expect(calls).toHaveLength(4);
  });

  it("stops at once on a fatal error, such as a rejected key", async () => {
    const { g, calls } = failing(() => new FatalGatewayError("OpenRouter 401"));
    await expect(runCases(two(), MODELS, g, { isFatal, concurrency: 1 })).rejects.toBeInstanceOf(FatalGatewayError);
    expect(calls).toEqual(["gemini", "claude"]);
  });
});
