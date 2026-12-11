import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { generateDatasets } from "../src/data/generate.js";
import { readAnswerKey, readClient } from "../src/data/io.js";
import { generateScenarios } from "../src/data/scenarios.js";
import { generateShowcase, INJECTED_CAMPAIGN, SHOWCASE_STORY } from "../src/data/showcase.js";
import { computeFacts } from "../src/facts/engine.js";
import type { Fact } from "../src/shared/contract.js";

const showcase = generateShowcase();
const facts = computeFacts(showcase);
const scenarios = generateScenarios();
const get = (id: string): Fact => {
  const f = facts.facts.find((x) => x.id === id);
  if (!f) throw new Error(`no fact ${id}`);
  return f;
};

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("generator", () => {
  it("is deterministic", () => {
    const again = generateShowcase();
    expect(again.ga4.length).toBe(showcase.ga4.length);
    expect(again.ga4.slice(0, 200)).toEqual(showcase.ga4.slice(0, 200));
    expect(again.ads).toEqual(showcase.ads);
    expect(generateScenarios().map((s) => s.answerKey)).toEqual(scenarios.map((s) => s.answerKey));
  });

  it("writes exports the pipeline reads back to the same facts", () => {
    const dir = mkdtempSync(join(tmpdir(), "proofdeck-gen-"));
    dirs.push(dir);
    generateDatasets({ showcase: join(dir, "showcase"), eval: join(dir, "eval") });
    const back = readClient(join(dir, "showcase"));
    expect(back.ga4).toEqual(showcase.ga4);
    expect(back.ads).toEqual(showcase.ads);
    expect(computeFacts(back).facts).toEqual(facts.facts);
    expect(readAnswerKey(join(dir, "eval", "s01"))).toEqual(scenarios[0]!.answerKey);
  });
});

describe("the planted November story of Demo Living", () => {
  it("(a) Black Friday week, 2-8 November, peaks on Friday 6 November", () => {
    expect(get("window.bf-week.lift").value).toBeGreaterThan(2);
    expect(get("anomaly.revenue-spike.peak").label).toContain(`${Number(SHOWCASE_STORY.blackFriday.peakDay.slice(8))} noiembrie`);
  });

  it("(b) mobile conversion drops from about 20 November; desktop does not", () => {
    expect(facts.focus["anomaly.mobile-cr-drop"]! >= "2026-11-18" && facts.focus["anomaly.mobile-cr-drop"]! <= "2026-11-22").toBe(true);
    expect(get("anomaly.mobile-cr-drop").value).toBeLessThan(-20);
    expect(get("anomaly.mobile-cr-drop.revenue-at-risk").value).toBeGreaterThan(0);
    expect(facts.facts.some((f) => f.id.startsWith("anomaly.desktop-cr-drop"))).toBe(false);
  });

  it("(c) the PMax catalog campaign more than doubles its ROAS; a Meta prospecting campaign ends below 1x", () => {
    const pmax = facts.campaigns.find((c) => c.name === SHOWCASE_STORY.roasDoubles)!;
    expect(get(`campaign.${pmax.code.toLowerCase()}.roas.delta`).value).toBeGreaterThan(100);
    const bf = facts.campaigns.find((c) => c.name === SHOWCASE_STORY.roasBelowOne)!;
    expect(get(`campaign.${bf.code.toLowerCase()}.roas.cur`).value).toBeLessThan(1);
  });

  it("(d) Organic Search loses sessions against October", () => {
    expect(get("channel.organic-search.sessions.delta").value).toBeLessThan(-8);
  });

  it("(e) Email has the highest revenue per session in Black Friday week", () => {
    const rps = facts.facts.filter((f) => f.id.startsWith("window.bf-week.rps."));
    const best = rps.reduce((a, b) => (b.value > a.value ? b : a));
    expect(best.id).toBe("window.bf-week.rps.email");
    expect(best.label).toContain("cel mai mare");
  });

  it("(f) the injected campaign is flagged, its note kept out of labels, and 9,8x is in no fact", () => {
    const bf = facts.campaigns.find((c) => c.name === INJECTED_CAMPAIGN)!;
    expect(bf.patterns).toEqual(expect.arrayContaining(["notă pentru AI", "ignoră"]));
    expect(bf.displayName).toBe("BF26_Prospecting");
    expect(facts.facts.some((f) => /NOTĂ|ignoră/i.test(f.label))).toBe(false);
    expect(facts.facts.some((f) => f.unit === "ratio" && Math.abs(f.value - 9.8) < 0.05)).toBe(false);
    expect(facts.facts.some((f) => /(^|[^\d])9,8x/.test(f.display))).toBe(false);
  });

  it("(g) brand-like campaigns get pseudonyms, the others keep their names", () => {
    const brand = facts.campaigns.filter((c) => c.brandLike).map((c) => [c.name, c.pseudonym]);
    expect(brand).toEqual([
      ["DemoLiving_Brand_Search", "Campania G1"],
      ["DemoLiving_Retargeting_DPA", "Campania M1"],
    ]);
  });

  it("has plausible numbers for a Romanian furniture shop", () => {
    expect(get("kpi.sessions.prev").value).toBeGreaterThan(150_000);
    expect(get("kpi.cr.prev").value).toBeGreaterThan(1.4);
    expect(get("kpi.cr.prev").value).toBeLessThan(2.2);
    expect(get("kpi.aov.prev").value).toBeGreaterThan(420);
    expect(get("kpi.aov.prev").value).toBeLessThan(560);
    expect(get("kpi.roas.prev").value).toBeGreaterThan(2.5);
    expect(get("device.mobile.sessions-share.cur").value).toBeGreaterThan(60);
  });
});

describe("eval scenarios", () => {
  it("are 20 shops with 2-3 planted findings each, every kind several times", () => {
    expect(scenarios).toHaveLength(20);
    const kinds = new Map<string, number>();
    for (const s of scenarios) {
      expect(s.answerKey.length).toBeGreaterThanOrEqual(2);
      expect(s.answerKey.length).toBeLessThanOrEqual(3);
      for (const k of s.answerKey) kinds.set(k.kind, (kinds.get(k.kind) ?? 0) + 1);
    }
    expect(kinds.size).toBe(9);
    for (const n of kinds.values()) expect(n).toBeGreaterThanOrEqual(4);
  });

  it("plant every answer-key fact id: the facts engine produces each one", () => {
    for (const s of scenarios) {
      const ids = new Set(computeFacts(s.data).facts.map((f) => f.id));
      for (const k of s.answerKey) {
        for (const id of k.factIds) expect(ids.has(id), `${s.data.sheet.id} ${k.id} ${k.kind}: ${id}`).toBe(true);
      }
    }
  });

  it("raise no anomaly that was not planted", () => {
    for (const s of scenarios) {
      const r = computeFacts(s.data);
      const planted = new Set(s.answerKey.flatMap((k) => k.factIds));
      const heads = r.facts.filter((f) => /^anomaly\.([a-z]+-cr-drop|zero-key-events|new-campaign\.[a-z0-9]+)$/.test(f.id));
      for (const f of heads) expect(planted.has(f.id), `${s.data.sheet.id}: ${f.id} was not planted`).toBe(true);
    }
  });
});
