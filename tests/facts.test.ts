import { describe, expect, it } from "vitest";
import type { ClientData, Ga4Row } from "../src/data/types.js";
import { findCrDrop, revenueSpikes, zeroKeyEventDays, type DayCounts } from "../src/facts/anomalies.js";
import { computeFacts } from "../src/facts/engine.js";
import { countNoun, display } from "../src/facts/format.js";

// A tiny shop by hand: three days in October, three in November, two campaigns.
const row = (date: string, channel: Ga4Row["channel"], device: Ga4Row["device"], campaign: string, sessions: number, engaged: number, keyEvents: number, revenue: number): Ga4Row => ({
  date,
  channel,
  device,
  campaign,
  sessions,
  engagedSessions: engaged,
  keyEvents,
  revenue,
});

const TINY: ClientData = {
  sheet: {
    id: "tiny",
    name: "Mini Shop",
    pseudonym: "Clientul Z",
    brandVariants: ["MiniShop"],
    industry: "Magazin de test",
    audience: "Directorul de marketing",
    goal: "Test.",
    current: { from: "2026-11-01", to: "2026-11-03" },
    previous: { from: "2026-10-01", to: "2026-10-03" },
    windows: [],
    seed: 1,
  },
  ga4: [
    row("2026-10-01", "Organic Search", "mobile", "(not set)", 100, 60, 2, 200),
    row("2026-10-01", "Paid Search", "desktop", "MiniShop_Brand", 50, 40, 2, 300),
    row("2026-10-02", "Organic Search", "mobile", "(not set)", 100, 50, 1, 100),
    row("2026-10-03", "Organic Search", "mobile", "(not set)", 50, 25, 1, 100),
    row("2026-11-01", "Organic Search", "mobile", "(not set)", 120, 72, 3, 330),
    row("2026-11-01", "Paid Search", "desktop", "MiniShop_Brand", 60, 48, 3, 450),
    row("2026-11-02", "Organic Search", "mobile", "(not set)", 80, 40, 1, 120),
    row("2026-11-02", "Paid Search", "desktop", "Promo_Noua", 20, 10, 1, 90),
    row("2026-11-03", "Organic Search", "mobile", "(not set)", 40, 20, 0, 0),
  ],
  ads: [
    { date: "2026-10-01", platform: "google_ads", campaign: "MiniShop_Brand", cost: 100, clicks: 55, impressions: 900 },
    { date: "2026-11-01", platform: "google_ads", campaign: "MiniShop_Brand", cost: 150, clicks: 66, impressions: 1000 },
    { date: "2026-11-02", platform: "google_ads", campaign: "Promo_Noua", cost: 50, clicks: 22, impressions: 700 },
  ],
};

const r = computeFacts(TINY);
const get = (id: string) => {
  const f = r.facts.find((x) => x.id === id);
  if (!f) throw new Error(`no fact ${id}`);
  return f;
};

describe("facts on a hand-made dataset", () => {
  it("computes the KPIs exactly", () => {
    // November: 320 sessions, 8 key events, 990 RON; October: 300 sessions, 6 key events, 700 RON.
    expect(get("kpi.sessions.cur")).toMatchObject({ value: 320, display: "320", period: "current", group: "kpi" });
    expect(get("kpi.sessions.prev").value).toBe(300);
    expect(get("kpi.sessions.delta")).toMatchObject({ value: 6.6667, display: "+6,7%", unit: "percent", period: "change" });
    expect(get("kpi.cr.cur")).toMatchObject({ value: 2.5, display: "2,50%" });
    expect(get("kpi.cr.prev").display).toBe("2,00%");
    expect(get("kpi.cr.delta")).toMatchObject({ value: 0.5, display: "+0,50 pp", unit: "pp" });
    expect(get("kpi.cr.delta-rel").display).toBe("+25,0%");
    expect(get("kpi.revenue.cur")).toMatchObject({ value: 990, display: "990 RON" });
    expect(get("kpi.revenue.delta").display).toBe("+41,4%");
    expect(get("kpi.aov.cur")).toMatchObject({ value: 123.75, display: "124 RON" });
    expect(get("kpi.engagement-rate.cur").display).toBe("59,4%");
    // ROAS on GA4 revenue from campaign rows: (450 + 90) / (150 + 50).
    expect(get("kpi.roas.cur")).toMatchObject({ value: 2.7, display: "2,7x" });
    expect(get("kpi.roas.prev").display).toBe("3,0x");
    expect(get("kpi.cpa.cur")).toMatchObject({ value: 50, display: "50,00 RON" });
    expect(get("kpi.ad-cost.delta").display).toBe("+100,0%");
  });

  it("explains each fact: formula with operands, source rows", () => {
    expect(get("kpi.cr.cur").formula).toBe("Evenimente cheie / sesiuni × 100 = 8 / 320 × 100");
    expect(get("kpi.cr.cur").rows).toBe(5);
    expect(get("kpi.cr.cur").source).toBe("Export GA4 (ga4.csv), 5 rânduri; 1–3 noiembrie");
    expect(get("kpi.roas.cur").source).toContain("ads.csv");
  });

  it("splits the revenue change into sessions, conversion and basket effects that add up exactly", () => {
    const total = get("decomp.revenue-change").value;
    const parts = ["decomp.sessions-effect", "decomp.cr-effect", "decomp.aov-effect"].map((id) => get(id).value);
    expect(total).toBe(290);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(total, 1);
    expect(get("decomp.cr-effect").formula).toContain("LMDI");
    expect(get("decomp.revenue-change").display).toBe("+290 RON");
  });

  it("segments by channel, device and campaign", () => {
    expect(get("channel.organic-search.sessions.delta").display).toBe("−4,0%");
    expect(get("channel.paid-search.roas.cur").display).toBe("2,7x");
    expect(get("device.mobile.cr.cur").display).toBe("1,67%");
    expect(get("device.desktop.sessions.cur").value).toBe(80);
    expect(r.campaigns.map((c) => [c.code, c.name, c.brandLike, c.pseudonym])).toEqual([
      ["G1", "MiniShop_Brand", true, "Campania G1"],
      ["G2", "Promo_Noua", false, "Promo_Noua"],
    ]);
    expect(get("campaign.g1.roas.cur").display).toBe("3,0x");
    expect(get("campaign.g1.roas.delta").display).toBe("0,0%");
    expect(r.facts.some((f) => f.id === "campaign.g2.roas.prev")).toBe(false);
  });

  it("finds the day without key events and the campaign that started this month", () => {
    expect(get("anomaly.zero-key-events")).toMatchObject({ value: 1, display: "1 zi", group: "anomaly", period: "window" });
    expect(get("anomaly.zero-key-events.sessions").value).toBe(40);
    expect(get("anomaly.new-campaign.g2")).toMatchObject({ value: 1, display: "1 zi" });
    expect(get("anomaly.new-campaign.g2").label).toContain("activă din 2 noiembrie");
  });

  it("gives every fact a unique, readable id and a series only when one exists", () => {
    const ids = r.facts.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    const series = new Set(r.series.map((s) => s.id));
    for (const f of r.facts) if (f.seriesId) expect(series.has(f.seriesId), `${f.id} -> ${f.seriesId}`).toBe(true);
    expect(r.series.find((s) => s.id === "daily.revenue")!.points).toEqual([
      { x: "2026-11-01", y: 780 },
      { x: "2026-11-02", y: 210 },
      { x: "2026-11-03", y: 0 },
    ]);
  });
});

describe("anomaly detection", () => {
  const days = (rates: number[], sessions = 4000): DayCounts[] =>
    rates.map((rate, i) => ({ date: `2026-11-${String(i + 1).padStart(2, "0")}`, sessions, keyEvents: Math.round((sessions * rate) / 100), revenue: sessions * rate * 5 }));

  it("finds a conversion drop, its date and both levels", () => {
    const drop = findCrDrop(days([...Array(14).fill(1.5), ...Array(16).fill(0.9)]), 1.5, new Set());
    expect(drop).not.toBeNull();
    expect(drop!.from).toBe("2026-11-15");
    expect(drop!.before).toBeCloseTo(1.5, 2);
    expect(drop!.after).toBeCloseTo(0.9, 2);
    expect(drop!.daysAfter).toBe(16);
  });

  it("does not report a flat month, a small dip, or the end of a promo as a drop", () => {
    expect(findCrDrop(days(Array(30).fill(1.5)), 1.5, new Set())).toBeNull();
    expect(findCrDrop(days([...Array(15).fill(1.5), ...Array(15).fill(1.4)]), 1.5, new Set())).toBeNull();
    expect(findCrDrop(days([...Array(7).fill(2.4), ...Array(23).fill(1.5)]), 1.5, new Set())).toBeNull();
  });

  it("leaves tracking gaps out of the search", () => {
    const series = days(Array(30).fill(1.5));
    series[9] = { ...series[9]!, keyEvents: 0 };
    series[10] = { ...series[10]!, keyEvents: 0 };
    expect(zeroKeyEventDays(series)).toEqual(["2026-11-10", "2026-11-11"]);
    expect(findCrDrop(series, 1.5, new Set(zeroKeyEventDays(series)))).toBeNull();
  });

  it("finds revenue spikes far above the median day", () => {
    const series = days(Array(30).fill(1.5));
    series[5] = { ...series[5]!, revenue: series[5]!.revenue * 4 };
    const s = revenueSpikes(series);
    expect(s?.days).toEqual(["2026-11-06"]);
    expect(revenueSpikes(days(Array(30).fill(1.5)))).toBeNull();
  });
});

describe("display strings", () => {
  it("follow ro-RO and Romanian counting", () => {
    expect(display(125431.37, "ron", "level")).toBe("125.431 RON");
    expect(display(52.4, "ron", "level")).toBe("52,40 RON");
    expect(display(-219562.3, "ron", "change")).toBe("−219.562 RON");
    expect(display(1.6234, "percent", "level")).toBe("1,62%");
    expect(display(61.43, "percent", "level")).toBe("61,4%");
    expect(display(12.44, "percent", "change")).toBe("+12,4%");
    expect(display(3.4167, "ratio", "level")).toBe("3,4x");
    expect(display(21, "days", "level")).toBe("21 de zile");
    expect(countNoun(240, "rând", "rânduri")).toBe("240 de rânduri");
    expect(countNoun(1316, "rând", "rânduri")).toBe("1.316 rânduri");
    expect(countNoun(1, "rând", "rânduri")).toBe("1 rând");
  });
});
