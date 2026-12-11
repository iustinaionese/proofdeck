// A sample deck for "Demo Living", noiembrie 2026, for the deck renderers and the web
// preview before the pipeline's own output exists. Daily rows come from a seeded generator;
// every fact is computed from them, and every number in the text is a fact's display
// string, so the sample is consistent the way a real run is. Synthetic data.

import type { ClaimStatus, Deck, DeckText, Fact, FactGroup, FactUnit, KpiTile, Series, Slide } from "../../shared/contract.js";
import { countNoun, formatNumber } from "../layout/format.js";

// ---------------------------------------------------------------------------
// Synthetic daily data: October and November 2026
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261106);
const noise = (amp: number) => (rand() * 2 - 1) * amp;

function monthDays(year: number, month: number): string[] {
  const n = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
}

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
const dayOf = (iso: string) => Number(iso.slice(8, 10));
const WEEKDAY_SHAPE = [1.12, 1.05, 1.0, 0.98, 0.97, 0.93, 0.95]; // Sun..Sat: furniture is browsed on Sundays

/** Integer split of `total` by weights, largest remainder first. */
function distribute(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (w / sum) * total);
  const out = raw.map((r) => Math.floor(r));
  let rest = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (const o of order) {
    if (rest <= 0) break;
    out[o.i] = (out[o.i] ?? 0) + 1;
    rest--;
  }
  return out;
}

type Device = "mobile" | "desktop" | "tablet";
const DEVICES: readonly Device[] = ["mobile", "desktop", "tablet"];

interface Day {
  date: string;
  sessions: Record<Device, number>;
  purchases: Record<Device, number>;
  revenue: number;
}

/** eMAG's Black Friday was Friday 6 November 2026; the week around it is 2–8 November. */
const BF_WEEK: Record<number, number> = { 2: 1.55, 3: 1.7, 4: 1.9, 5: 2.3, 6: 3.0, 7: 2.1, 8: 1.6 };
const LATE_NOV: Record<number, number> = { 9: 1.2, 27: 1.35, 28: 1.2, 29: 1.15, 30: 1.3 };

function simulate(dates: readonly string[], totalSessions: number, month: "oct" | "nov"): Day[] {
  const weights = dates.map((d) => {
    const day = dayOf(d);
    const lift = month === "nov" ? (BF_WEEK[day] ?? LATE_NOV[day] ?? 1) : day >= 26 ? 1.08 : 1;
    return (WEEKDAY_SHAPE[weekday(d)] ?? 1) * lift * (1 + noise(0.04));
  });
  const sessions = distribute(totalSessions, weights);
  return dates.map((date, i) => {
    const s = sessions[i] ?? 0;
    const day = dayOf(date);
    const mobile = Math.round(s * (0.7 + noise(0.012)));
    const tablet = Math.round(s * 0.02);
    const split: Record<Device, number> = { mobile, desktop: s - mobile - tablet, tablet };
    const bf = month === "nov" && BF_WEEK[day] !== undefined;
    const cr: Record<Device, number> =
      month === "oct"
        ? { mobile: 1.22 + noise(0.1), desktop: 2.48 + noise(0.15), tablet: 1.6 + noise(0.4) }
        : {
            mobile: bf ? 1.72 + noise(0.08) : day >= 20 ? 0.92 + noise(0.07) : 1.3 + noise(0.08),
            desktop: bf ? 2.95 + noise(0.12) : 2.48 + noise(0.14),
            tablet: 1.7 + noise(0.4),
          };
    const purchases = Object.fromEntries(DEVICES.map((d) => [d, Math.round((split[d] * cr[d]) / 100)])) as Record<Device, number>;
    const aov = month === "oct" ? 348 + noise(14) : bf ? 367 + noise(10) : 355 + noise(14);
    const orders = purchases.mobile + purchases.desktop + purchases.tablet;
    return { date, sessions: split, purchases, revenue: Math.round(orders * aov) };
  });
}

const OCT = simulate(monthDays(2026, 10), 181_240, "oct");
const NOV = simulate(monthDays(2026, 11), 214_380, "nov");

const sum = (days: readonly Day[], f: (d: Day) => number) => days.reduce((a, d) => a + f(d), 0);
const between = (days: readonly Day[], from: number, to: number) => days.filter((d) => dayOf(d.date) >= from && dayOf(d.date) <= to);
const allSessions = (d: Day) => d.sessions.mobile + d.sessions.desktop + d.sessions.tablet;
const allPurchases = (d: Day) => d.purchases.mobile + d.purchases.desktop + d.purchases.tablet;
const crOf = (days: readonly Day[], dev?: Device) =>
  (100 * sum(days, (d) => (dev ? d.purchases[dev] : allPurchases(d)))) / sum(days, (d) => (dev ? d.sessions[dev] : allSessions(d)));

// Ad platforms (campaign x day exports), totals per month in RON.
const CAMPAIGNS = [
  { name: "DemoLiving_Brand_Search", slug: "demoliving-brand-search", platform: "Google Ads", oct: [15_200, 198_400], nov: [18_400, 236_900] },
  { name: "PMax_Catalog_Canapele", slug: "pmax-catalog-canapele", platform: "Google Ads", oct: [38_900, 140_000], nov: [41_200, 325_400] },
  { name: "Meta_Retargeting_Catalog", slug: "meta-retargeting-catalog", platform: "Meta Ads", oct: [12_800, 52_500], nov: [14_300, 61_500] },
  { name: "Search_Generic_Mobilier", slug: "search-generic-mobilier", platform: "Google Ads", oct: [39_500, 150_100], nov: [46_800, 168_500] },
  { name: "BF26_Prospecting", slug: "bf26-prospecting", platform: "Meta Ads", oct: null, nov: [22_600, 19_900] },
] as const;

// GA4 sessions by default channel group (short Romanian names, as on charts).
const CHANNELS: ReadonlyArray<readonly [string, number, number]> = [
  ["Căutare plătită", 38_100, 47_300],
  ["Căutare organică", 52_400, 41_900],
  ["Direct", 30_200, 35_600],
  ["Cumpărături cu plată", 21_500, 33_800],
  ["Social plătit", 19_400, 31_200],
  ["E-mail", 9_800, 14_100],
  ["Social organic", 6_300, 6_900],
  ["Recomandare", 3_540, 3_580],
];
const EMAIL_BF_WEEK = { sessions: 5_640, revenue: 120_696 }; // GA4, channel = Email, 2–8 November

// ---------------------------------------------------------------------------
// Facts
// ---------------------------------------------------------------------------

const ron = (v: number) => `${formatNumber(v, Math.abs(v) >= 100 ? 0 : 2)} RON`;
const pct = (v: number, d = 2) => `${formatNumber(v, d)}%`;
const change = (v: number) => `${formatNumber(v, 1, "always")}%`;
const pp = (v: number) => `${formatNumber(v, 2, "always")} pp`;
const ratio = (v: number) => `${formatNumber(v, 1)}x`;
const count = (v: number) => formatNumber(v, 0);
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const growth = (cur: number, prev: number) => round((cur / prev - 1) * 100, 4);

// Source strings in the contract's style: "export GA4, 1.830 rânduri; filtru: dispozitiv = mobil".
const GA4_NOV = `export GA4, ${countNoun(30 * 24, "rând", "rânduri")}; noiembrie 2026`;
const GA4_BOTH = `export GA4, ${countNoun(61 * 24, "rând", "rânduri")}; octombrie și noiembrie 2026`;
const ga4 = (rows: number, when: string) => `export GA4, ${countNoun(rows, "rând", "rânduri")}; ${when}`;
const MIXED_NOV = `export Google Ads, Meta Ads și GA4, ${countNoun(870, "rând", "rânduri")}; noiembrie 2026`;
const MIXED_BOTH = `export Google Ads, Meta Ads și GA4, ${countNoun(1738, "rând", "rânduri")}; oct. și nov. 2026`;
const ADS_NOV = `export Google Ads și Meta Ads, ${countNoun(150, "rând", "rânduri")}; noiembrie 2026`;
const ADS_BOTH = `export Google Ads și Meta Ads, ${countNoun(274, "rând", "rânduri")}; oct. și nov. 2026`;

const facts: Fact[] = [];
function fact(
  id: string,
  label: string,
  value: number,
  unit: FactUnit,
  display: string,
  group: FactGroup,
  period: Fact["period"],
  formula: string,
  source: string,
  rows: number,
  seriesId: string | null = null,
): Fact {
  const f: Fact = { id, label, value, unit, display, group, period, formula, source, rows, seriesId };
  facts.push(f);
  return f;
}

// KPIs
const revCur = sum(NOV, (d) => d.revenue);
const revPrev = sum(OCT, (d) => d.revenue);
const sesCur = sum(NOV, allSessions);
const sesPrev = sum(OCT, allSessions);
const purCur = sum(NOV, allPurchases);
const purPrev = sum(OCT, allPurchases);
const crCur = crOf(NOV);
const crPrev = crOf(OCT);
const aovCur = revCur / purCur;
const aovPrev = revPrev / purPrev;
const costCur = CAMPAIGNS.reduce((a, c) => a + c.nov[0], 0);
const costPrev = CAMPAIGNS.reduce((a, c) => a + (c.oct?.[0] ?? 0), 0);
const paidRevCur = CAMPAIGNS.reduce((a, c) => a + c.nov[1], 0);
const paidRevPrev = CAMPAIGNS.reduce((a, c) => a + (c.oct?.[1] ?? 0), 0);
const roasCur = paidRevCur / costCur;
const roasPrev = paidRevPrev / costPrev;
const cpaCur = costCur / purCur;
const cpaPrev = costPrev / purPrev;

const F = {
  revCur: fact("kpi.revenue.cur", "Venit total, noiembrie", revCur, "ron", ron(revCur), "kpi", "current", "suma venitului din achiziții (purchaseRevenue), 1–30 noiembrie", GA4_NOV, 720, "daily.revenue"),
  revDelta: fact("kpi.revenue.delta", "Venit total, față de octombrie", growth(revCur, revPrev), "percent", change(growth(revCur, revPrev)), "kpi", "change", "(venit noiembrie ÷ venit octombrie − 1) × 100", GA4_BOTH, 1464, "daily.revenue"),
  sesCur: fact("kpi.sessions.cur", "Sesiuni, noiembrie", sesCur, "count", count(sesCur), "kpi", "current", "suma sesiunilor, 1–30 noiembrie", GA4_NOV, 720, "daily.sessions"),
  sesDelta: fact("kpi.sessions.delta", "Sesiuni, față de octombrie", growth(sesCur, sesPrev), "percent", change(growth(sesCur, sesPrev)), "kpi", "change", "(sesiuni noiembrie ÷ sesiuni octombrie − 1) × 100", GA4_BOTH, 1464, "daily.sessions"),
  crCur: fact("kpi.cr.cur", "Rata de conversie, noiembrie", round(crCur, 4), "percent", pct(crCur), "kpi", "current", "achiziții (evenimente cheie) ÷ sesiuni × 100", GA4_NOV, 720),
  crDelta: fact("kpi.cr.delta", "Rata de conversie, față de octombrie", round(crCur - crPrev, 4), "pp", pp(crCur - crPrev), "kpi", "change", "rata din noiembrie − rata din octombrie, în puncte procentuale", GA4_BOTH, 1464),
  aovCur: fact("kpi.aov.cur", "Valoarea medie a comenzii, noiembrie", round(aovCur, 2), "ron", ron(aovCur), "kpi", "current", "venit ÷ achiziții", GA4_NOV, 720),
  aovDelta: fact("kpi.aov.delta", "Valoarea medie a comenzii, față de octombrie", growth(aovCur, aovPrev), "percent", change(growth(aovCur, aovPrev)), "kpi", "change", "(valoarea medie din noiembrie ÷ cea din octombrie − 1) × 100", GA4_BOTH, 1464),
  roasCur: fact("kpi.roas.cur", "ROAS campanii plătite, noiembrie", round(roasCur, 4), "ratio", ratio(roasCur), "kpi", "current", "venit atribuit campaniilor ÷ costul anunțurilor", ADS_NOV, 150, "campaign.roas"),
  roasDelta: fact("kpi.roas.delta", "ROAS campanii plătite, față de octombrie", growth(roasCur, roasPrev), "percent", change(growth(roasCur, roasPrev)), "kpi", "change", "(ROAS noiembrie ÷ ROAS octombrie − 1) × 100", ADS_BOTH, 274, "campaign.roas"),
  cpaCur: fact("kpi.cpa.cur", "Cost per achiziție, noiembrie", round(cpaCur, 2), "ron", ron(cpaCur), "kpi", "current", "costul anunțurilor ÷ toate achizițiile din GA4", MIXED_NOV, 870),
  cpaDelta: fact("kpi.cpa.delta", "Cost per achiziție, față de octombrie", growth(cpaCur, cpaPrev), "percent", change(growth(cpaCur, cpaPrev)), "kpi", "change", "(CPA noiembrie ÷ CPA octombrie − 1) × 100", MIXED_BOTH, 1738),
} satisfies Record<string, Fact>;

// Black Friday week
const bfDays = between(NOV, 2, 8);
const bfRevenue = sum(bfDays, (d) => d.revenue);
const octDailyAvg = revPrev / OCT.length;
const peak = NOV.find((d) => dayOf(d.date) === 6);
const W = {
  bfRevenue: fact("window.bf-week.revenue", "Venit, 2–8 noiembrie", bfRevenue, "ron", ron(bfRevenue), "anomaly", "window", "suma venitului, 2–8 noiembrie", ga4(168, "2–8 noiembrie 2026"), 168, "daily.revenue"),
  bfShare: fact("window.bf-week.revenue-share", "Ponderea săptămânii Black Friday în venitul lunii", round((100 * bfRevenue) / revCur, 4), "percent", pct((100 * bfRevenue) / revCur, 1), "anomaly", "window", "venit 2–8 noiembrie ÷ venit noiembrie × 100", GA4_NOV, 720, "daily.revenue"),
  bfLift: fact("window.bf-week.lift", "Venit mediu zilnic 2–8 noiembrie, față de media zilnică din octombrie", round(bfRevenue / 7 / octDailyAvg, 4), "ratio", ratio(bfRevenue / 7 / octDailyAvg), "anomaly", "window", "(venit 2–8 noiembrie ÷ 7) ÷ (venit octombrie ÷ 31)", ga4(912, "octombrie și 2–8 noiembrie 2026"), 912, "daily.revenue"),
  bfPeak: fact("window.bf-peak.revenue", "Venit, 6 noiembrie (Black Friday)", peak?.revenue ?? 0, "ron", ron(peak?.revenue ?? 0), "anomaly", "window", "suma venitului din 6 noiembrie", ga4(24, "6 noiembrie 2026"), 24, "daily.revenue"),
  emailRps: fact("channel.email.rps.bf-week", "Venit pe sesiune din e-mail, 2–8 noiembrie", round(EMAIL_BF_WEEK.revenue / EMAIL_BF_WEEK.sessions, 2), "ron", ron(EMAIL_BF_WEEK.revenue / EMAIL_BF_WEEK.sessions), "channel", "window", "venit din e-mail ÷ sesiuni din e-mail, 2–8 noiembrie", `export GA4, ${countNoun(21, "rând", "rânduri")}; filtru: canal = E-mail, 2–8 noiembrie`, 21),
} satisfies Record<string, Fact>;

// The mobile conversion-rate drop: a change point on 20 November, desktop as the control.
const before = between(NOV, 9, 19);
const after = between(NOV, 20, 30);
const mobBefore = crOf(before, "mobile");
const mobAfter = crOf(after, "mobile");
const mobSessionsAfter = sum(after, (d) => d.sessions.mobile);
const atRisk = mobSessionsAfter * ((mobBefore - mobAfter) / 100) * aovCur;
const A = {
  mobBefore: fact("anomaly.mobile-cr-drop.before", "Rata de conversie pe mobil, 9–19 noiembrie", round(mobBefore, 4), "percent", pct(mobBefore), "anomaly", "window", "achiziții pe mobil ÷ sesiuni pe mobil × 100, 9–19 noiembrie", `export GA4, ${countNoun(88, "rând", "rânduri")}; filtru: dispozitiv = mobil, 9–19 noiembrie`, 88, "device.cr.daily.mobile"),
  mobAfter: fact("anomaly.mobile-cr-drop.after", "Rata de conversie pe mobil, 20–30 noiembrie", round(mobAfter, 4), "percent", pct(mobAfter), "anomaly", "window", "achiziții pe mobil ÷ sesiuni pe mobil × 100, 20–30 noiembrie", `export GA4, ${countNoun(88, "rând", "rânduri")}; filtru: dispozitiv = mobil, 20–30 noiembrie`, 88, "device.cr.daily.mobile"),
  mobDrop: fact("anomaly.mobile-cr-drop.drop", "Scăderea ratei de conversie pe mobil după 20 noiembrie", round(mobAfter - mobBefore, 4), "pp", pp(mobAfter - mobBefore), "anomaly", "change", "rata 20–30 noiembrie − rata 9–19 noiembrie, pe mobil", `export GA4, ${countNoun(176, "rând", "rânduri")}; filtru: dispozitiv = mobil, 9–30 noiembrie`, 176, "device.cr.daily.mobile"),
  risk: fact("anomaly.mobile-cr-drop.revenue-at-risk", "Venit la risc din scăderea conversiei pe mobil", Math.round(atRisk), "ron", ron(atRisk), "anomaly", "window", `sesiuni pe mobil 20–30 noiembrie (${count(mobSessionsAfter)}) × (rata înainte − rata după) × valoarea medie a comenzii`, `export GA4, ${countNoun(176, "rând", "rânduri")}; filtru: dispozitiv = mobil, 9–30 noiembrie`, 176, "device.cr.daily.mobile"),
  deskBefore: fact("device.desktop.cr.before", "Rata de conversie pe desktop, 9–19 noiembrie", round(crOf(before, "desktop"), 4), "percent", pct(crOf(before, "desktop")), "device", "window", "achiziții pe desktop ÷ sesiuni pe desktop × 100, 9–19 noiembrie", `export GA4, ${countNoun(88, "rând", "rânduri")}; filtru: dispozitiv = desktop, 9–19 noiembrie`, 88, "device.cr.daily.desktop"),
  deskAfter: fact("device.desktop.cr.after", "Rata de conversie pe desktop, 20–30 noiembrie", round(crOf(after, "desktop"), 4), "percent", pct(crOf(after, "desktop")), "device", "window", "achiziții pe desktop ÷ sesiuni pe desktop × 100, 20–30 noiembrie", `export GA4, ${countNoun(88, "rând", "rânduri")}; filtru: dispozitiv = desktop, 20–30 noiembrie`, 88, "device.cr.daily.desktop"),
} satisfies Record<string, Fact>;

// Campaigns
const campaign = (slug: string) => CAMPAIGNS.find((c) => c.slug === slug);
const pmax = campaign("pmax-catalog-canapele");
const bf26 = campaign("bf26-prospecting");
const pmaxRoas = pmax ? pmax.nov[1] / pmax.nov[0] : 0;
const pmaxRoasPrev = pmax?.oct ? pmax.oct[1] / pmax.oct[0] : 0;
const pmaxRows = `export Google Ads, ${countNoun(61, "rând", "rânduri")}; filtru: campanie = PMax_Catalog_Canapele`;
const pmaxNov = `export Google Ads, ${countNoun(30, "rând", "rânduri")}; filtru: campanie = PMax_Catalog_Canapele, noiembrie`;
const pmaxOct = `export Google Ads, ${countNoun(31, "rând", "rânduri")}; filtru: campanie = PMax_Catalog_Canapele, octombrie`;
const bf26Rows = `export Meta Ads, ${countNoun(30, "rând", "rânduri")}; filtru: campanie = BF26_Prospecting`;
const C = {
  pmaxRoas: fact("campaign.pmax-catalog-canapele.roas.cur", "ROAS PMax_Catalog_Canapele, noiembrie", round(pmaxRoas, 4), "ratio", ratio(pmaxRoas), "campaign", "current", "venit atribuit ÷ cost, noiembrie", pmaxNov, 30, "campaign.roas"),
  pmaxRoasPrev: fact("campaign.pmax-catalog-canapele.roas.prev", "ROAS PMax_Catalog_Canapele, octombrie", round(pmaxRoasPrev, 4), "ratio", ratio(pmaxRoasPrev), "campaign", "previous", "venit atribuit ÷ cost, octombrie", pmaxOct, 31, "campaign.roas"),
  pmaxCostDelta: fact("campaign.pmax-catalog-canapele.cost.delta", "Cost PMax_Catalog_Canapele, față de octombrie", growth(pmax?.nov[0] ?? 1, pmax?.oct?.[0] ?? 1), "percent", change(growth(pmax?.nov[0] ?? 1, pmax?.oct?.[0] ?? 1)), "campaign", "change", "(cost noiembrie ÷ cost octombrie − 1) × 100", pmaxRows, 61),
  pmaxRevPrev: fact("campaign.pmax-catalog-canapele.revenue.prev", "Venit atribuit PMax_Catalog_Canapele, octombrie", pmax?.oct?.[1] ?? 0, "ron", ron(pmax?.oct?.[1] ?? 0), "campaign", "previous", "venitul atribuit de Google Ads campaniei, octombrie", pmaxOct, 31),
  pmaxRev: fact("campaign.pmax-catalog-canapele.revenue.cur", "Venit atribuit PMax_Catalog_Canapele, noiembrie", pmax?.nov[1] ?? 0, "ron", ron(pmax?.nov[1] ?? 0), "campaign", "current", "venitul atribuit de Google Ads campaniei, noiembrie", pmaxNov, 30),
  bf26Cost: fact("campaign.bf26-prospecting.cost.cur", "Cost BF26_Prospecting, noiembrie", bf26?.nov[0] ?? 0, "ron", ron(bf26?.nov[0] ?? 0), "campaign", "current", "suma costului zilnic, noiembrie", bf26Rows, 30),
  bf26Rev: fact("campaign.bf26-prospecting.revenue.cur", "Venit atribuit BF26_Prospecting, noiembrie", bf26?.nov[1] ?? 0, "ron", ron(bf26?.nov[1] ?? 0), "campaign", "current", "venitul atribuit de Meta campaniei, noiembrie", bf26Rows, 30),
  bf26Roas: fact("campaign.bf26-prospecting.roas.cur", "ROAS BF26_Prospecting, noiembrie", round((bf26?.nov[1] ?? 0) / (bf26?.nov[0] ?? 1), 4), "ratio", ratio((bf26?.nov[1] ?? 0) / (bf26?.nov[0] ?? 1)), "campaign", "current", "venit atribuit ÷ cost, noiembrie", bf26Rows, 30, "campaign.roas"),
} satisfies Record<string, Fact>;

// Organic Search
const organic = CHANNELS.find((c) => c[0] === "Căutare organică") ?? ["", 1, 1];
const O = {
  cur: fact("channel.organic-search.sessions.cur", "Sesiuni din Căutare organică, noiembrie", organic[2], "count", count(organic[2]), "channel", "current", "suma sesiunilor cu canalul Organic Search, 1–30 noiembrie", `export GA4, ${countNoun(90, "rând", "rânduri")}; filtru: canal = Organic Search, noiembrie`, 90, "channel.sessions"),
  prev: fact("channel.organic-search.sessions.prev", "Sesiuni din Căutare organică, octombrie", organic[1], "count", count(organic[1]), "channel", "previous", "suma sesiunilor cu canalul Organic Search, 1–31 octombrie", `export GA4, ${countNoun(93, "rând", "rânduri")}; filtru: canal = Organic Search, octombrie`, 93, "channel.sessions"),
  delta: fact("channel.organic-search.sessions.delta", "Sesiuni din Căutare organică, față de octombrie", growth(organic[2], organic[1]), "percent", change(growth(organic[2], organic[1])), "channel", "change", "(sesiuni noiembrie ÷ sesiuni octombrie − 1) × 100", `export GA4, ${countNoun(183, "rând", "rânduri")}; filtru: canal = Organic Search`, 183, "channel.sessions"),
} satisfies Record<string, Fact>;

// ---------------------------------------------------------------------------
// Series
// ---------------------------------------------------------------------------

const daily = (days: readonly Day[], f: (d: Day) => number) => days.map((d) => ({ x: d.date, y: f(d) }));
const dailyCr = (days: readonly Day[], dev: Device) => daily(days, (d) => round((100 * d.purchases[dev]) / d.sessions[dev], 2));
const byRoasDesc = [...CAMPAIGNS].sort((a, b) => b.nov[1] / b.nov[0] - a.nov[1] / a.nov[0]);
const bySessionsDesc = [...CHANNELS].sort((a, b) => b[2] - a[2]);

export const sampleSeries: Series[] = [
  { id: "daily.revenue", label: "Venit zilnic", kind: "daily", unit: "ron", points: daily(NOV, (d) => d.revenue), compare: daily(OCT, (d) => d.revenue) },
  { id: "daily.sessions", label: "Sesiuni zilnice", kind: "daily", unit: "count", points: daily(NOV, allSessions), compare: daily(OCT, allSessions) },
  { id: "device.cr.daily.mobile", label: "Rata de conversie zilnică, mobil", kind: "daily", unit: "percent", points: dailyCr(NOV, "mobile"), compare: dailyCr(OCT, "mobile") },
  { id: "device.cr.daily.desktop", label: "Rata de conversie zilnică, desktop", kind: "daily", unit: "percent", points: dailyCr(NOV, "desktop"), compare: dailyCr(OCT, "desktop") },
  {
    id: "channel.sessions",
    label: "Sesiuni pe canal",
    kind: "categorical",
    unit: "count",
    points: bySessionsDesc.map(([x, , nov]) => ({ x, y: nov })),
    compare: bySessionsDesc.map(([x, oct]) => ({ x, y: oct })),
  },
  {
    id: "campaign.roas",
    label: "ROAS pe campanie",
    kind: "categorical",
    unit: "ratio",
    points: byRoasDesc.map((c) => ({ x: c.name, y: round(c.nov[1] / c.nov[0], 2) })),
    compare: byRoasDesc.flatMap((c) => (c.oct ? [{ x: c.name, y: round(c.oct[1] / c.oct[0], 2) }] : [])),
  },
];

// ---------------------------------------------------------------------------
// The deck, as src/deck/spec.ts would build it from an approved narrative
// ---------------------------------------------------------------------------

const notesOrder: Fact[] = [];
let claimNo = 0;

/** Footnote numbers for facts, in order of first citation across the deck. */
function cite(...cited: Fact[]): number[] {
  return cited.map((f) => {
    let i = notesOrder.indexOf(f);
    if (i < 0) i = notesOrder.push(f) - 1;
    return i + 1;
  });
}

function claim(text: string, ...cited: Fact[]): DeckText {
  claimNo++;
  return { text, claimId: `A${String(claimNo).padStart(2, "0")}`, footnotes: cite(...cited) };
}

/** A number as prose uses it after "cu": no sign ("cu 28,7%"). */
const bare = (f: Fact) => f.display.replace(/^[+−-]/, "");

function tile(label: string, value: Fact, delta: Fact, good: boolean): KpiTile {
  const tone = delta.value > 0.05 ? "up" : delta.value < -0.05 ? "down" : "flat";
  return { label, value: value.display, delta: `${delta.display} față de octombrie`, tone, good, footnotes: cite(value, delta) };
}

const titleSlide: Slide = {
  id: "s01-title",
  type: "title",
  title: claim(`Venitul a crescut cu ${bare(F.revDelta)} în luna Black Friday; conversia pe mobil a scăzut după 20 noiembrie`, F.revDelta),
  subtitle: "Demo Living · Raport lunar de performanță · noiembrie 2026",
  meta: "Pregătit de Iustin-Flavius Aionese pentru directorul de marketing · 1 decembrie 2026",
};

const summaryItems = [
  claim(`Venitul din noiembrie a fost ${F.revCur.display}, cu ${bare(F.revDelta)} peste octombrie; săptămâna Black Friday (2–8 noiembrie) a adus ${W.bfShare.display} din el.`, F.revCur, F.revDelta, W.bfShare),
  claim(`După 20 noiembrie, rata de conversie pe mobil a scăzut la ${A.mobAfter.display}, de la ${A.mobBefore.display}; pe desktop a rămas aproape aceeași. Diferența înseamnă ${A.risk.display} venit la risc.`, A.mobBefore, A.mobAfter, A.risk),
  claim(`PMax_Catalog_Canapele a ajuns la un ROAS de ${C.pmaxRoas.display}, iar BF26_Prospecting a rămas la ${C.bf26Roas.display}; propunem mutarea bugetului spre prima.`, C.pmaxRoas, C.bf26Roas),
];

const tiles: KpiTile[] = [
  tile("Venit total", F.revCur, F.revDelta, true),
  tile("Sesiuni", F.sesCur, F.sesDelta, true),
  tile("Rata de conversie", F.crCur, F.crDelta, true),
  tile("Valoarea medie a comenzii", F.aovCur, F.aovDelta, true),
  tile("ROAS campanii plătite", F.roasCur, F.roasDelta, true),
  tile("Cost per achiziție", F.cpaCur, F.cpaDelta, false),
];

const insightBf: Slide = {
  id: "s04-insight-bf",
  type: "insight",
  title: claim(`Săptămâna Black Friday (2–8 noiembrie) a adus ${W.bfShare.display} din venitul lunii`, W.bfShare),
  body: claim(
    `Între 2 și 8 noiembrie, venitul a fost ${W.bfRevenue.display}, de ${W.bfLift.display.replace(/x$/, "")} ori media zilnică din octombrie. Ziua de vârf a fost 6 noiembrie, Black Friday la eMAG, cu ${W.bfPeak.display}. E-mailul a avut cel mai mare venit pe sesiune în această săptămână: ${W.emailRps.display}.`,
    W.bfRevenue,
    W.bfLift,
    W.bfPeak,
    W.emailRps,
  ),
  chart: { kind: "line", seriesId: "daily.revenue", title: "Venit zilnic, RON: noiembrie față de octombrie", highlight: "2026-11-06" },
  hypothesis: null,
};

const insightMobile: Slide = {
  id: "s05-insight-mobile",
  type: "insight",
  title: claim("Conversia pe mobil a scăzut după 20 noiembrie, iar pe desktop a rămas stabilă"),
  body: claim(
    `Între 9 și 19 noiembrie, rata de conversie pe mobil a fost ${A.mobBefore.display}; între 20 și 30 noiembrie, ${A.mobAfter.display}. Pe desktop, rata a fost ${A.deskBefore.display}, apoi ${A.deskAfter.display}. La traficul de pe mobil din această perioadă, diferența înseamnă ${A.risk.display} venit la risc.`,
    A.mobBefore,
    A.mobAfter,
    A.deskBefore,
    A.deskAfter,
    A.risk,
  ),
  chart: { kind: "line", seriesId: "device.cr.daily.mobile", title: "Rata de conversie zilnică pe mobil, %: noiembrie față de octombrie", highlight: "2026-11-20" },
  hypothesis: claim("Scăderea coincide cu perioada de după Black Friday. De verificat: o schimbare în checkout-ul de pe mobil, la plată sau la livrare, făcută în jurul datei de 20 noiembrie."),
};

const insightPmax: Slide = {
  id: "s06-insight-pmax",
  type: "insight",
  title: claim(`ROAS-ul campaniei PMax pentru canapele a urcat de la ${C.pmaxRoasPrev.display} la ${C.pmaxRoas.display}`, C.pmaxRoasPrev, C.pmaxRoas),
  body: claim(
    `Costul campaniei a crescut cu ${bare(C.pmaxCostDelta)}, iar venitul atribuit a urcat de la ${C.pmaxRevPrev.display} la ${C.pmaxRev.display}. În aceeași lună, BF26_Prospecting (Meta) a cheltuit ${C.bf26Cost.display} și a adus ${C.bf26Rev.display}, adică un ROAS de ${C.bf26Roas.display}.`,
    C.pmaxCostDelta,
    C.pmaxRevPrev,
    C.pmaxRev,
    C.bf26Cost,
    C.bf26Rev,
    C.bf26Roas,
  ),
  chart: { kind: "bar", seriesId: "campaign.roas", title: "ROAS pe campanie, noiembrie (și octombrie)", highlight: "PMax_Catalog_Canapele" },
  hypothesis: null,
};

const insightOrganic: Slide = {
  id: "s07-insight-organic",
  type: "insight",
  title: claim(`Sesiunile din căutarea organică au scăzut cu ${bare(O.delta)} față de octombrie`, O.delta),
  body: claim(
    `Căutarea organică a adus ${O.cur.display} de sesiuni în noiembrie, față de ${O.prev.display} în octombrie, în timp ce traficul total a crescut. Exportul GA4 nu arată cauza scăderii.`,
    O.cur,
    O.prev,
  ),
  chart: { kind: "bar", seriesId: "channel.sessions", title: "Sesiuni pe canal, noiembrie (și octombrie)", highlight: "Căutare organică" },
  hypothesis: claim("Scăderea poate veni dintr-o schimbare de clasare în Google sau dintr-o problemă tehnică pe site, de exemplu pagini scoase din index. De verificat în Search Console."),
};

const recommendations: Slide = {
  id: "s08-recommendations",
  type: "recommendations",
  title: "Propunem patru acțiuni, primele două în această săptămână",
  items: [
    { ...claim(`Testați checkout-ul pe mobil, pas cu pas, pe iOS și Android: rata de conversie pe mobil a fost ${A.mobAfter.display} după 20 noiembrie.`, A.mobAfter), priority: "high" },
    { ...claim(`Mutați bugetul BF26_Prospecting, ${C.bf26Cost.display} în noiembrie, spre PMax_Catalog_Canapele, care a avut un ROAS de ${C.pmaxRoas.display}.`, C.bf26Cost, C.pmaxRoas), priority: "high" },
    { ...claim(`Verificați în Search Console clasările și paginile indexate: sesiunile din căutarea organică au scăzut cu ${bare(O.delta)}.`, O.delta), priority: "medium" },
    { ...claim(`Păstrați campaniile de e-mail în săptămânile cu promoții: în săptămâna Black Friday, e-mailul a adus ${W.emailRps.display} venit pe sesiune.`, W.emailRps), priority: "low" },
  ],
};

const next: Slide = {
  id: "s09-next",
  type: "next",
  title: "Pașii următori: două verificări și o mutare de buget până pe 18 decembrie",
  questions: [
    claim("Ați schimbat ceva în checkout, la plată sau la livrare pe mobil, în jurul datei de 20 noiembrie?"),
    claim("Ați modificat site-ul în octombrie sau noiembrie, de exemplu URL-uri, redirecționări sau pagini șterse?"),
    claim("Putem muta bugetul BF26_Prospecting din decembrie spre PMax_Catalog_Canapele?"),
  ],
  steps: [
    "14 decembrie · Test de checkout pe mobil, pe iOS și Android · Echipa tehnică Demo Living",
    "15 decembrie · Bugetul BF26_Prospecting mutat spre PMax_Catalog_Canapele · Agenția",
    "18 decembrie · Analiza din Search Console pentru căutarea organică · Agenția",
    "8 ianuarie · Raportul pentru decembrie · Agenția",
  ],
};

// Build order = slide order, so footnotes are numbered as the reader meets them.
const summary: Slide = { id: "s02-summary", type: "summary", title: "Pe scurt: venit mai mare, conversie mai slabă pe mobil, buget de mutat", items: summaryItems };
const kpis: Slide = { id: "s03-kpis", type: "kpis", title: "Indicatorii lunii: venit și trafic în creștere, cost per achiziție mai mare", tiles };

const sources: Slide = {
  id: "s10-sources",
  type: "sources",
  title: "Surse și metodă",
  notes: notesOrder.map((f, i) => ({ n: i + 1, factId: f.id, label: f.label, display: f.display, formula: f.formula, source: f.source })),
  aiNote:
    "Text redactat cu AI (Gemini 4 Hydrogen) din cifrele de mai sus, verificat automat și aprobat de Iustin-Flavius Aionese pe 1 decembrie 2026. Cifrele sunt calculate de cod din exporturile clientului; datele sunt sintetice.",
};

export const sampleDeck: Deck = {
  id: "demo-living-2026-11",
  model: "google/gemini-4-hydrogen",
  title: "Demo Living · noiembrie 2026",
  slides: [titleSlide, summary, kpis, insightBf, insightMobile, insightPmax, insightOrganic, recommendations, next, sources],
  // The sample stands for a deck a person approved (its AI note says so).
  approval: { at: "2026-12-01T10:00" },
};

export const sampleFacts: Fact[] = facts;

/** Claim statuses for thumbnails: hypotheses need a person, everything else passed. */
export const sampleClaimStatuses: Record<string, ClaimStatus> = Object.fromEntries(
  sampleDeck.slides.flatMap((s) => {
    const texts: Array<DeckText | null> =
      s.type === "title"
        ? [s.title]
        : s.type === "summary" || s.type === "recommendations"
          ? s.items
          : s.type === "insight"
            ? [s.title, s.body, s.hypothesis]
            : s.type === "next"
              ? s.questions
              : [];
    return texts.flatMap((t) => (t?.claimId ? [[t.claimId, s.type === "insight" && t === s.hypothesis ? "to_check" : "verified"] as const] : []));
  }),
);
