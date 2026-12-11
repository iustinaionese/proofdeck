// Assembles run.json for the web app: the showcase client, both models.

import { eachDay, roMonthYear, roRange } from "../data/dates.js";
import { countNoun } from "../facts/format.js";
import type { Deck, ModelRun, RunData } from "../shared/contract.js";
import type { PreparedClient, ModelResult } from "./report.js";
import { summarize } from "./report.js";

export interface RunInput {
  prep: PreparedClient;
  results: readonly ModelResult[];
  decks: readonly Deck[];
  mode: "live" | "replay";
  canned: boolean;
  generatedAt: string;
}

export const deckFileFor = (clientId: string, modelKey: string) => `decks/${clientId}-${modelKey}.pptx`;

export function buildRunData(input: RunInput): RunData {
  const { prep, results } = input;
  const { sheet } = prep.data;
  const runs: ModelRun[] = results.map((r, i) => ({
    model: r.model.id,
    label: r.model.label,
    provider: input.canned ? "Răspunsuri simulate, fără model (doar pentru dezvoltare)" : r.model.provider,
    narrative: r.narrative,
    claims: r.claims,
    deck: input.decks[i]!,
    deckFile: deckFileFor(sheet.id, r.model.key),
    costUsd: round6(r.call.costUsd),
    latencyMs: Math.round(r.call.latencyMs),
    inputTokens: r.call.inputTokens,
    outputTokens: r.call.outputTokens,
    summary: summarize(r.claims),
  }));
  const all = results.flatMap((r) => r.claims);
  const total = summarize(all);
  const rows = prep.data.ga4.length + prep.data.ads.length;
  const pseudonyms = dedupe(prep.pseudonyms.map((p) => ({ real: p.real, pseudonym: p.pseudonym, kind: p.kind })));
  const injections = prep.flagged.map((f) => ({ field: f.field, text: f.text, patterns: f.patterns }));
  const repeated = all.filter((c) => c.checks.some((k) => k.id === "V6" && k.status === "block")).length;
  const period = `${roRange(sheet.previous.from, sheet.current.to)} ${sheet.current.to.slice(0, 4)}`;
  const brandCampaigns = prep.facts.campaigns.filter((c) => c.brandLike).length;
  return {
    meta: {
      generatedAt: input.generatedAt,
      mode: input.mode,
      calls: results.length,
      cacheHits: results.filter((r) => r.call.replayed).length,
      costUsd: round6(results.reduce((s, r) => s + r.call.costUsd, 0)),
      ...(input.canned ? { canned: true } : {}),
    },
    brief: {
      clientName: sheet.name,
      pseudonym: sheet.pseudonym,
      industry: sheet.industry,
      month: roMonthYear(sheet.current.from),
      previousMonth: roMonthYear(sheet.previous.from),
      audience: sheet.audience,
      goal: sheet.goal,
    },
    dataset: {
      rows,
      days: eachDay(sheet.previous.from, sheet.current.to).length,
      from: sheet.previous.from,
      to: sheet.current.to,
      channels: [...new Set(prep.data.ga4.map((r) => r.channel))],
      devices: [...new Set(prep.data.ga4.map((r) => r.device))],
      campaigns: prep.facts.campaigns.map((c) => ({ name: c.name, pseudonym: c.pseudonym, platform: c.platform, suspicious: c.patterns.length > 0 })),
    },
    facts: prep.facts.facts,
    series: prep.facts.series,
    safety: { pseudonyms, injections, realNamesInPrompt: prep.realNamesInPrompt },
    pipeline: [
      {
        stage: "data",
        label: "Date",
        count: countNoun(rows, "rând", "rânduri"),
        detail: `Export GA4 pe zile, canale, dispozitive și campanii (${countNoun(prep.data.ga4.length, "rând", "rânduri")}) și costurile din Google Ads și Meta Ads (${countNoun(prep.data.ads.length, "rând", "rânduri")}), ${period}.`,
      },
      {
        stage: "facts",
        label: "Calcule",
        count: countNoun(prep.facts.facts.length, "fapt", "fapte"),
        detail: `KPI, canale, dispozitive, campanii, anomalii și descompunerea venitului, calculate de cod. Modelul vede doar tabelul de fapte, cu ${countNoun(pseudonyms.length, "pseudonim", "pseudonime")} în locul numelor reale.`,
      },
      {
        stage: "ai",
        label: "AI",
        count: countNoun(results.length, "model", "modele"),
        detail: input.canned
          ? "Răspunsuri simulate pentru dezvoltare: încă nu există înregistrări ale modelelor."
          : `${results.map((r) => `${r.model.label} (${r.model.provider.replace(/, prin OpenRouter$/, "")})`).join(" și ")}, prin OpenRouter, fixate pe furnizorul producătorului, fără rezervă.`,
      },
      {
        stage: "checks",
        label: "Verificări",
        count: countNoun(total.claims, "afirmație", "afirmații"),
        detail: `V1–V6 pe fiecare afirmație: ${countNoun(total.verified, "afirmație verificată", "afirmații verificate")}, ${total.toCheck} de confirmat, ${total.blocked} blocate. Textul suspect din ${injections.length === 1 ? "numele unei campanii" : "date"} a fost repetat în ${countNoun(repeated, "afirmație", "afirmații")}.`,
      },
      {
        stage: "review",
        label: "Om",
        count: countNoun(total.claims - total.blocked, "afirmație de revizuit", "afirmații de revizuit"),
        detail: "Consultantul aprobă, editează sau respinge fiecare afirmație; o editare reia verificările V2–V4 pe loc.",
      },
      {
        stage: "deck",
        label: "Prezentare",
        count: countNoun(results.length, "fișier .pptx", "fișiere .pptx"),
        detail: `Aceeași specificație, în PowerPoint și în previzualizarea HTML. Numele reale (${brandCampaigns ? "clientul și campaniile de brand" : "clientul"}) revin abia aici, după verificări.`,
      },
    ],
    runs,
  };
}

function dedupe<T extends { real: string }>(xs: T[]): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => (seen.has(x.real) ? false : (seen.add(x.real), true)));
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

