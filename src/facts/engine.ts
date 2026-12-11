// The facts engine: every number that can appear in the deck, computed by code from
// the exports, with a Romanian label, an exact display string, the formula with its
// operands and the rows behind it. The model only ever sees this table.
// Fact ids are documented in src/facts/ids.md.

import { describeCampaigns, PLATFORM_LABEL, type CampaignInfo } from "../data/campaigns.js";
import { eachDay, roDate, roMonth, roRange } from "../data/dates.js";
import { DEVICES, NO_CAMPAIGN, type AdRow, type Channel, type ClientData, type Device, type Ga4Row } from "../data/types.js";
import { MINUS } from "../shared/checks.js";
import type { Fact, FactGroup, FactUnit, Series, SeriesPoint, SourceSample } from "../shared/contract.js";
import { findCrDrop, revenueSpikes, zeroKeyEventDays, type DayCounts } from "./anomalies.js";
import { countNoun, display, storeValue, type Shape } from "./format.js";
import { adsSample, ga4Sample, type Ga4Column } from "./sample.js";
import { CHANNEL_RO, CHANNEL_SHORT_RO, CHANNEL_SLUG, DEVICE_ON, DEVICE_RO, KPI_NAME_RO, METRIC_RO, PAID_CHANNELS, type MetricKey } from "./labels.js";

export interface FactsResult {
  facts: Fact[];
  series: Series[];
  campaigns: CampaignInfo[];
  /** For each fact, the x value (a date or a label) of its series that it is about. */
  focus: Record<string, string>;
}

interface Agg {
  sessions: number;
  engaged: number;
  keyEvents: number;
  revenue: number;
  rows: number;
}

interface AdAgg {
  cost: number;
  rows: number;
}

function agg(rows: readonly Ga4Row[]): Agg {
  const a: Agg = { sessions: 0, engaged: 0, keyEvents: 0, revenue: 0, rows: rows.length };
  for (const r of rows) {
    a.sessions += r.sessions;
    a.engaged += r.engagedSessions;
    a.keyEvents += r.keyEvents;
    a.revenue += r.revenue;
  }
  return a;
}

function aggAds(rows: readonly AdRow[]): AdAgg {
  return { cost: rows.reduce((s, r) => s + r.cost, 0), rows: rows.length };
}

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : Number.NaN);
const div = (a: number, b: number) => (b > 0 ? a / b : Number.NaN);
const change = (cur: number, prev: number) => (prev !== 0 && Number.isFinite(prev) && Number.isFinite(cur) ? ((cur - prev) / Math.abs(prev)) * 100 : Number.NaN);

interface FactInput {
  id: string;
  label: string;
  value: number;
  unit: FactUnit;
  group: FactGroup;
  period: Fact["period"];
  shape?: Shape;
  decimals?: number;
  formula: string;
  source: string;
  rows: number;
  seriesId?: string | null;
  focus?: string;
  sample?: SourceSample[];
}

class FactList {
  readonly facts: Fact[] = [];
  readonly focus: Record<string, string> = {};
  private readonly ids = new Set<string>();

  add(f: FactInput): Fact | null {
    // A ratio over nothing (no sessions, no cost) is not a fact.
    if (!Number.isFinite(f.value)) return null;
    if (this.ids.has(f.id)) throw new Error(`duplicate fact id ${f.id}`);
    this.ids.add(f.id);
    const value = storeValue(f.value, f.unit);
    const fact: Fact = {
      id: f.id,
      label: f.label,
      value,
      unit: f.unit,
      display: display(value, f.unit, f.shape ?? (f.period === "change" ? "change" : "level"), f.decimals),
      group: f.group,
      period: f.period,
      formula: f.formula,
      source: f.source,
      rows: f.rows,
      seriesId: f.seriesId ?? null,
      ...(f.sample?.length ? { sample: f.sample } : {}),
    };
    this.facts.push(fact);
    if (f.focus) this.focus[f.id] = f.focus;
    return fact;
  }

  get(id: string): Fact | undefined {
    return this.facts.find((f) => f.id === id);
  }
}

// How each metric is computed, labelled and explained.
interface Ctx {
  g: Agg;
  ads: AdAgg;
  /** GA4 rows that carry a campaign: the revenue ROAS is computed on. */
  paid: Agg;
  /** Revenue of the whole selection's period, for shares. */
  totalRevenue: number;
  totalSessions: number;
  /** The rows themselves, for the source samples. */
  rows: { g: readonly Ga4Row[]; ads: readonly AdRow[]; paid: readonly Ga4Row[] };
}

interface MetricDef {
  key: MetricKey | "revenue-share" | "sessions-share";
  unit: FactUnit;
  /** Rates get a change in points (and a relative one); other metrics a change in percent. */
  rateDecimals?: number;
  value: (c: Ctx) => number;
  formula: (c: Ctx) => string;
  uses: "ga4" | "ads" | "both";
  /** GA4 columns the formula reads, the first one sorting the sample. */
  used: Ga4Column[];
}

const show = (v: number, unit: FactUnit, decimals?: number) => display(storeValue(v, unit), unit, "level", decimals);

const METRICS: Record<MetricDef["key"], MetricDef> = {
  sessions: { key: "sessions", used: ["sessions"], unit: "count", value: (c) => c.g.sessions, formula: (c) => `Suma sesiunilor din rândurile selectate = ${show(c.g.sessions, "count")}`, uses: "ga4" },
  "engaged-sessions": {
    key: "engaged-sessions", used: ["engagedSessions", "sessions"],
    unit: "count",
    value: (c) => c.g.engaged,
    formula: (c) => `Suma sesiunilor cu interacțiune din rândurile selectate = ${show(c.g.engaged, "count")}`,
    uses: "ga4",
  },
  "engagement-rate": {
    key: "engagement-rate", used: ["sessions", "engagedSessions"],
    unit: "percent",
    rateDecimals: 1,
    value: (c) => pct(c.g.engaged, c.g.sessions),
    formula: (c) => `Sesiuni cu interacțiune / sesiuni × 100 = ${show(c.g.engaged, "count")} / ${show(c.g.sessions, "count")} × 100`,
    uses: "ga4",
  },
  "key-events": {
    key: "key-events", used: ["keyEvents"],
    unit: "count",
    value: (c) => c.g.keyEvents,
    formula: (c) => `Suma evenimentelor cheie (achiziții) din rândurile selectate = ${show(c.g.keyEvents, "count")}`,
    uses: "ga4",
  },
  cr: {
    key: "cr", used: ["sessions", "keyEvents"],
    unit: "percent",
    rateDecimals: 2,
    value: (c) => pct(c.g.keyEvents, c.g.sessions),
    formula: (c) => `Evenimente cheie / sesiuni × 100 = ${show(c.g.keyEvents, "count")} / ${show(c.g.sessions, "count")} × 100`,
    uses: "ga4",
  },
  revenue: { key: "revenue", used: ["totalRevenue"], unit: "ron", value: (c) => c.g.revenue, formula: (c) => `Suma venitului total din rândurile selectate = ${show(c.g.revenue, "ron")}`, uses: "ga4" },
  aov: {
    key: "aov", used: ["totalRevenue", "keyEvents"],
    unit: "ron",
    value: (c) => div(c.g.revenue, c.g.keyEvents),
    formula: (c) => `Venit total / evenimente cheie = ${show(c.g.revenue, "ron")} / ${show(c.g.keyEvents, "count")}`,
    uses: "ga4",
  },
  "ad-cost": { key: "ad-cost", used: [], unit: "ron", value: (c) => c.ads.cost, formula: (c) => `Suma costurilor din rândurile selectate = ${show(c.ads.cost, "ron")}`, uses: "ads" },
  roas: {
    key: "roas", used: ["totalRevenue"],
    unit: "ratio",
    value: (c) => div(c.paid.revenue, c.ads.cost),
    formula: (c) => `Venit GA4 din campanii / costul anunțurilor = ${show(c.paid.revenue, "ron")} / ${show(c.ads.cost, "ron")}`,
    uses: "both",
  },
  cpa: {
    key: "cpa", used: ["keyEvents"],
    unit: "ron",
    value: (c) => div(c.ads.cost, c.paid.keyEvents),
    formula: (c) => `Costul anunțurilor / evenimente cheie din campanii = ${show(c.ads.cost, "ron")} / ${show(c.paid.keyEvents, "count")}`,
    uses: "both",
  },
  rps: {
    key: "rps", used: ["totalRevenue", "sessions"],
    unit: "ron",
    value: (c) => div(c.g.revenue, c.g.sessions),
    formula: (c) => `Venit total / sesiuni = ${show(c.g.revenue, "ron")} / ${show(c.g.sessions, "count")}`,
    uses: "ga4",
  },
  "revenue-share": {
    key: "revenue-share", used: ["totalRevenue"],
    unit: "percent",
    value: (c) => pct(c.g.revenue, c.totalRevenue),
    formula: (c) => `Venitul selecției / venitul total al lunii × 100 = ${show(c.g.revenue, "ron")} / ${show(c.totalRevenue, "ron")} × 100`,
    uses: "ga4",
  },
  "sessions-share": {
    key: "sessions-share", used: ["sessions"],
    unit: "percent",
    value: (c) => pct(c.g.sessions, c.totalSessions),
    formula: (c) => `Sesiunile selecției / toate sesiunile lunii × 100 = ${show(c.g.sessions, "count")} / ${show(c.totalSessions, "count")} × 100`,
    uses: "ga4",
  },
};

const METRIC_LABEL: Record<MetricDef["key"], string> = {
  ...METRIC_RO,
  "revenue-share": "Ponderea în venitul total",
  "sessions-share": "Ponderea în sesiuni",
};

type Want = "cur" | "prev" | "delta";

interface Scope {
  prefix: string; // "kpi", "channel.email"
  group: FactGroup;
  /** ", canal E-mail" or " pe mobil": goes after the metric name in labels. */
  subject: string;
  /** Text for the source line: "canal = E-mail". */
  filter: string | null;
  cur: Ctx;
  prev: Ctx | null;
  series: Partial<Record<MetricDef["key"], string>>;
  focus?: string;
}

/**
 * The tool everything below uses: per metric, the current value, the previous one and
 * the change, with labels, formulas and sources written the same way everywhere.
 */
function emitMetrics(list: FactList, s: Scope, wants: [MetricDef["key"], Want[]][], periods: Periods): void {
  for (const [key, want] of wants) {
    const m = METRICS[key];
    const name = (s.group === "kpi" ? KPI_NAME_RO[key as MetricKey] : undefined) ?? METRIC_LABEL[key];
    const rowsOf = (r: Rows) => (m.uses === "ga4" ? r.g : m.uses === "ads" ? r.ads : r.paid + r.ads);
    const sourceOf = (r: Rows, range: string) => source(m.uses, r, range, s.filter);
    const curRows = rowsIn(s.cur);
    const seriesId = s.series[key] ?? null;
    const sampleOf = (c: Ctx, p?: Ctx): SourceSample[] => [
      ...(m.uses !== "ads" ? [ga4Sample(m.used, m.uses === "both" ? c.rows.paid : c.rows.g, p ? (m.uses === "both" ? p.rows.paid : p.rows.g) : [])] : []),
      ...(m.uses !== "ga4" ? [adsSample(c.rows.ads, p ? p.rows.ads : [])] : []),
    ];
    const cur = m.value(s.cur);
    if (want.includes("cur")) {
      list.add({
        id: `${s.prefix}.${key}.cur`,
        label: `${name}${s.subject}, ${periods.curMonth}`,
        value: cur,
        unit: m.unit,
        group: s.group,
        period: "current",
        decimals: m.rateDecimals,
        formula: m.formula(s.cur),
        source: sourceOf(curRows, periods.curRange),
        rows: rowsOf(curRows),
        seriesId,
        focus: s.focus,
        sample: sampleOf(s.cur),
      });
    }
    if (!s.prev) continue;
    const prev = m.value(s.prev);
    const prevRows = rowsIn(s.prev);
    if (want.includes("prev")) {
      list.add({
        id: `${s.prefix}.${key}.prev`,
        label: `${name}${s.subject}, ${periods.prevMonth}`,
        value: prev,
        unit: m.unit,
        group: s.group,
        period: "previous",
        decimals: m.rateDecimals,
        formula: m.formula(s.prev),
        source: sourceOf(prevRows, periods.prevRange),
        rows: rowsOf(prevRows),
        seriesId,
        focus: s.focus,
        sample: sampleOf(s.prev),
      });
    }
    if (!want.includes("delta") || !Number.isFinite(cur) || !Number.isFinite(prev)) continue;
    const bothRows: Rows = { g: curRows.g + prevRows.g, ads: curRows.ads + prevRows.ads, paid: curRows.paid + prevRows.paid };
    const both = rowsOf(bothRows);
    const bothSource = sourceOf(bothRows, periods.bothRange);
    const curShow = show(cur, m.unit, m.rateDecimals);
    const prevShow = show(prev, m.unit, m.rateDecimals);
    if (m.rateDecimals !== undefined) {
      list.add({
        id: `${s.prefix}.${key}.delta`,
        label: `${name}${s.subject}: variație în puncte procentuale, ${periods.curMonth} față de ${periods.prevMonth}`,
        value: cur - prev,
        unit: "pp",
        group: s.group,
        period: "change",
        decimals: m.rateDecimals,
        formula: `${curShow} ${MINUS} ${prevShow}`,
        source: bothSource,
        rows: both,
        seriesId,
        focus: s.focus,
        sample: sampleOf(s.cur, s.prev),
      });
      list.add({
        id: `${s.prefix}.${key}.delta-rel`,
        label: `${name}${s.subject}: variație relativă, ${periods.curMonth} față de ${periods.prevMonth}`,
        value: change(cur, prev),
        unit: "percent",
        group: s.group,
        period: "change",
        formula: `(${curShow} ${MINUS} ${prevShow}) / ${prevShow} × 100`,
        source: bothSource,
        rows: both,
        seriesId,
        focus: s.focus,
        sample: sampleOf(s.cur, s.prev),
      });
    } else {
      list.add({
        id: `${s.prefix}.${key}.delta`,
        label: `${name}${s.subject}: variație ${periods.curMonth} față de ${periods.prevMonth}`,
        value: change(cur, prev),
        unit: "percent",
        group: s.group,
        period: "change",
        formula: `(${curShow} ${MINUS} ${prevShow}) / ${prevShow} × 100`,
        source: bothSource,
        rows: both,
        seriesId,
        focus: s.focus,
        sample: sampleOf(s.cur, s.prev),
      });
    }
  }
}

interface Rows {
  g: number;
  ads: number;
  paid: number;
}

const rowsIn = (c: Ctx): Rows => ({ g: c.g.rows, ads: c.ads.rows, paid: c.paid.rows });

function source(uses: MetricDef["uses"], r: Rows, range: string, filter: string | null): string {
  const f = filter ? `; ${filter}` : "";
  const ga4 = `export GA4 (ga4.csv), ${countNoun(r.g, "rând", "rânduri")}`;
  const ads = `export costuri Google Ads și Meta Ads (ads.csv), ${countNoun(r.ads, "rând", "rânduri")}`;
  const paid = `export GA4 (ga4.csv), ${countNoun(r.paid, "rând", "rânduri")} cu campanie`;
  const what = uses === "ga4" ? ga4 : uses === "ads" ? ads : `${paid} și ${ads}`;
  return `${what[0]!.toUpperCase()}${what.slice(1)}; ${range}${f}`;
}

interface Periods {
  curMonth: string;
  prevMonth: string;
  curRange: string;
  prevRange: string;
  bothRange: string;
}

const inRange = (d: string, r: { from: string; to: string }) => d >= r.from && d <= r.to;

function dailyCounts(rows: readonly Ga4Row[], days: readonly string[]): DayCounts[] {
  const by = new Map<string, DayCounts>(days.map((d) => [d, { date: d, sessions: 0, keyEvents: 0, revenue: 0 }]));
  for (const r of rows) {
    const c = by.get(r.date);
    if (!c) continue;
    c.sessions += r.sessions;
    c.keyEvents += r.keyEvents;
    c.revenue += r.revenue;
  }
  return days.map((d) => by.get(d)!);
}

export function computeFacts(data: ClientData): FactsResult {
  const { sheet } = data;
  const periods: Periods = {
    curMonth: roMonth(sheet.current.from),
    prevMonth: roMonth(sheet.previous.from),
    curRange: roRange(sheet.current.from, sheet.current.to),
    prevRange: roRange(sheet.previous.from, sheet.previous.to),
    bothRange: roRange(sheet.previous.from, sheet.current.to),
  };
  const campaigns = describeCampaigns(data.ga4, data.ads, [sheet.name, ...sheet.brandVariants]);
  const gCur = data.ga4.filter((r) => inRange(r.date, sheet.current));
  const gPrev = data.ga4.filter((r) => inRange(r.date, sheet.previous));
  const aCur = data.ads.filter((r) => inRange(r.date, sheet.current));
  const aPrev = data.ads.filter((r) => inRange(r.date, sheet.previous));
  const curDays = eachDay(sheet.current.from, sheet.current.to);
  const prevDays = eachDay(sheet.previous.from, sheet.previous.to);
  const list = new FactList();

  const ctx = (g: readonly Ga4Row[], a: readonly AdRow[], all: readonly Ga4Row[]): Ctx => {
    const paidRows = g.filter((r) => r.campaign !== NO_CAMPAIGN);
    const total = agg(all);
    return { g: agg(g), ads: aggAds(a), paid: agg(paidRows), totalRevenue: total.revenue, totalSessions: total.sessions, rows: { g, ads: a, paid: paidRows } };
  };

  // --- KPIs ---------------------------------------------------------------
  const kCur = ctx(gCur, aCur, gCur);
  const kPrev = ctx(gPrev, aPrev, gPrev);
  const all: Want[] = ["cur", "prev", "delta"];
  emitMetrics(
    list,
    { prefix: "kpi", group: "kpi", subject: "", filter: null, cur: kCur, prev: kPrev, series: { revenue: "daily.revenue", sessions: "daily.sessions" } },
    [
      ["sessions", all],
      ["engaged-sessions", all],
      ["engagement-rate", all],
      ["key-events", all],
      ["cr", all],
      ["revenue", all],
      ["aov", all],
      ["ad-cost", all],
      ["roas", all],
      ["cpa", all],
    ],
    periods,
  );

  // --- Channels -----------------------------------------------------------
  const curSessions = new Map<Channel, number>();
  for (const r of gCur) curSessions.set(r.channel, (curSessions.get(r.channel) ?? 0) + r.sessions);
  const channels = [...new Set(data.ga4.map((r) => r.channel))].sort((a, b) => (curSessions.get(b) ?? 0) - (curSessions.get(a) ?? 0));
  for (const ch of channels) {
    const slug = CHANNEL_SLUG[ch];
    const chCampaigns = new Set(campaigns.filter((c) => c.channel === ch).map((c) => c.name));
    const cCur = ctx(
      gCur.filter((r) => r.channel === ch),
      aCur.filter((r) => chCampaigns.has(r.campaign)),
      gCur,
    );
    const cPrev = ctx(
      gPrev.filter((r) => r.channel === ch),
      aPrev.filter((r) => chCampaigns.has(r.campaign)),
      gPrev,
    );
    const paid = PAID_CHANNELS.has(ch) && chCampaigns.size > 0;
    emitMetrics(
      list,
      {
        prefix: `channel.${slug}`,
        group: "channel",
        subject: `, canal ${CHANNEL_RO[ch]}`,
        filter: `canal = ${CHANNEL_RO[ch]}`,
        cur: cCur,
        prev: cPrev.g.sessions > 0 ? cPrev : null,
        series: { sessions: "channel.sessions", revenue: "channel.revenue" },
        focus: CHANNEL_SHORT_RO[ch],
      },
      [
        ["sessions", ["cur", "delta"]],
        ["cr", ["cur"]],
        ["revenue", ["cur", "delta"]],
        ["revenue-share", ["cur"]],
        ["rps", ["cur"]],
        ...(paid ? ([["ad-cost", ["cur"]], ["roas", ["cur", "prev", "delta"]]] as [MetricDef["key"], Want[]][]) : []),
      ],
      periods,
    );
  }

  // --- Devices ------------------------------------------------------------
  const devices = DEVICES.filter((d) => data.ga4.some((r) => r.device === d));
  for (const dev of devices) {
    const dCur = ctx(gCur.filter((r) => r.device === dev), [], gCur);
    const dPrev = ctx(gPrev.filter((r) => r.device === dev), [], gPrev);
    emitMetrics(
      list,
      {
        prefix: `device.${dev}`,
        group: "device",
        subject: ` ${DEVICE_ON[dev]}`,
        filter: `dispozitiv = ${DEVICE_RO[dev]}`,
        cur: dCur,
        prev: dPrev.g.sessions > 0 ? dPrev : null,
        series: { cr: `device.cr.daily.${dev}` },
      },
      [
        ["sessions", ["cur", "delta"]],
        ["sessions-share", ["cur"]],
        ["cr", ["cur", "prev", "delta"]],
        ["revenue", ["cur", "delta"]],
        ["aov", ["cur"]],
      ],
      periods,
    );
  }

  // --- Campaigns ----------------------------------------------------------
  for (const c of campaigns) {
    const gc = (rows: readonly Ga4Row[]) => rows.filter((r) => r.campaign === c.name);
    const ac = (rows: readonly AdRow[]) => rows.filter((r) => r.campaign === c.name);
    const cur = ctx(gc(gCur), ac(aCur), gCur);
    const prev = ctx(gc(gPrev), ac(aPrev), gPrev);
    if (cur.ads.rows === 0 && cur.g.rows === 0) continue;
    emitMetrics(
      list,
      {
        prefix: `campaign.${c.code.toLowerCase()}`,
        group: "campaign",
        subject: `, campania ${c.displayName} (${PLATFORM_LABEL[c.platform]})`,
        filter: `campanie = ${c.displayName}`,
        cur,
        prev: prev.ads.rows > 0 ? prev : null,
        series: { roas: "campaign.roas", "ad-cost": "campaign.ad-cost" },
        focus: c.displayName,
      },
      [
        ["ad-cost", ["cur", "delta"]],
        ["revenue", ["cur", "delta"]],
        ["roas", ["cur", "prev", "delta"]],
        ["cpa", ["cur"]],
      ],
      periods,
    );
  }

  // --- Anomalies ----------------------------------------------------------
  const totalDaily = dailyCounts(gCur, curDays);
  const gaps = zeroKeyEventDays(totalDaily);
  const gapSet = new Set(gaps);
  for (const dev of devices) {
    const prevRate = pct(agg(gPrev.filter((r) => r.device === dev)).keyEvents, agg(gPrev.filter((r) => r.device === dev)).sessions);
    const drop = findCrDrop(
      dailyCounts(
        gCur.filter((r) => r.device === dev),
        curDays,
      ),
      prevRate,
      gapSet,
    );
    if (!drop) continue;
    const aov = list.get(`device.${dev}.aov.cur`);
    const base = `anomaly.${dev}-cr-drop`;
    const on = DEVICE_ON[dev];
    const since = roDate(drop.from);
    const afterRange = roRange(drop.from, drop.to);
    const beforeRange = roRange(drop.beforeFrom, drop.beforeTo);
    const rowsAfter = gCur.filter((r) => r.device === dev && r.date >= drop.from && !gapSet.has(r.date)).length;
    const rowsBoth = gCur.filter((r) => r.device === dev && r.date >= drop.beforeFrom && !gapSet.has(r.date)).length;
    const src = (n: number, range: string) => `Export GA4 (ga4.csv), ${countNoun(n, "rând", "rânduri")}; ${range}; dispozitiv = ${DEVICE_RO[dev]}`;
    const method = `Punct de schimbare găsit prin segmentare binară a evenimentelor cheie zilnice (model Poisson, statistică ${drop.strength.toFixed(0)})`;
    const devAfter = gCur.filter((r) => r.device === dev && r.date >= drop.from && !gapSet.has(r.date));
    const devBefore = gCur.filter((r) => r.device === dev && r.date >= drop.beforeFrom && r.date < drop.from && !gapSet.has(r.date));
    const common = {
      group: "anomaly" as const,
      period: "window" as const,
      seriesId: `device.cr.daily.${dev}`,
      focus: drop.from,
      sample: [ga4Sample(["sessions", "keyEvents"], devAfter, devBefore)],
    };
    const beforeShow = show(drop.before, "percent", 2);
    const afterShow = show(drop.after, "percent", 2);
    list.add({ ...common, id: base, label: `Scăderea ratei de conversie ${on} din ${since}, variație relativă (${afterRange} față de ${beforeRange})`, value: change(drop.after, drop.before), unit: "percent", shape: "change", formula: `(${afterShow} ${MINUS} ${beforeShow}) / ${beforeShow} × 100. ${method}.`, source: src(rowsBoth, roRange(drop.beforeFrom, drop.to)), rows: rowsBoth });
    list.add({ ...common, id: `${base}.pp`, label: `Scăderea ratei de conversie ${on} din ${since}, în puncte procentuale`, value: drop.after - drop.before, unit: "pp", shape: "change", decimals: 2, formula: `${afterShow} ${MINUS} ${beforeShow}`, source: src(rowsBoth, roRange(drop.beforeFrom, drop.to)), rows: rowsBoth });
    list.add({ ...common, id: `${base}.before`, label: `Rata de conversie ${on} înainte de ${since} (${beforeRange})`, value: drop.before, unit: "percent", decimals: 2, formula: `Evenimente cheie / sesiuni × 100, ${beforeRange}`, source: src(rowsBoth - rowsAfter, beforeRange), rows: rowsBoth - rowsAfter });
    list.add({ ...common, id: `${base}.after`, label: `Rata de conversie ${on} din ${since} (${afterRange})`, value: drop.after, unit: "percent", decimals: 2, formula: `Evenimente cheie / sesiuni × 100, ${afterRange}`, source: src(rowsAfter, afterRange), rows: rowsAfter });
    list.add({ ...common, id: `${base}.days`, label: `Zile cu rata de conversie scăzută ${on} (${afterRange})`, value: drop.daysAfter, unit: "days", formula: `Zilele de la ${since} până la sfârșitul lunii${gaps.length ? ", fără zilele fără evenimente cheie" : ""}`, source: src(rowsAfter, afterRange), rows: rowsAfter });
    list.add({ ...common, id: `${base}.sessions-after`, label: `Sesiuni ${on} din ${since} (${afterRange})`, value: drop.sessionsAfter, unit: "count", formula: `Suma sesiunilor ${on}, ${afterRange}`, source: src(rowsAfter, afterRange), rows: rowsAfter });
    if (aov) {
      list.add({
        ...common,
        id: `${base}.revenue-at-risk`,
        label: `Venit expus de scăderea ratei de conversie ${on} (${afterRange})`,
        value: drop.sessionsAfter * ((drop.before - drop.after) / 100) * aov.value,
        unit: "ron",
        formula: `Sesiuni după scădere × (rata înainte ${MINUS} rata după) × AOV ${on} = ${show(drop.sessionsAfter, "count")} × (${beforeShow} ${MINUS} ${afterShow}) × ${aov.display}`,
        source: src(rowsBoth, roRange(drop.beforeFrom, drop.to)),
        rows: rowsBoth,
      });
    }
  }

  if (gaps.length) {
    const gapRows = gCur.filter((r) => gapSet.has(r.date));
    const gapSessions = gapRows.reduce((s, r) => s + r.sessions, 0);
    const rest = agg(gCur.filter((r) => !gapSet.has(r.date)));
    const when = gaps.length > 2 ? gaps.map(roDate).join(", ") : roRange(gaps[0]!, gaps[gaps.length - 1]!);
    const src = `Export GA4 (ga4.csv), ${countNoun(gapRows.length, "rând", "rânduri")}; ${when}`;
    const common = { group: "anomaly" as const, period: "window" as const, seriesId: "daily.revenue", focus: gaps[0]!, sample: [ga4Sample(["sessions", "keyEvents"], gapRows)] };
    list.add({ ...common, id: "anomaly.zero-key-events", label: `Zile cu sesiuni, dar fără niciun eveniment cheie (${when})`, value: gaps.length, unit: "days", formula: "Zilele lunii în care suma evenimentelor cheie este 0, deși există sesiuni", source: src, rows: gapRows.length });
    list.add({ ...common, id: "anomaly.zero-key-events.sessions", label: `Sesiuni în zilele fără evenimente cheie (${when})`, value: gapSessions, unit: "count", formula: `Suma sesiunilor din ${when}`, source: src, rows: gapRows.length });
    const crRest = pct(rest.keyEvents, rest.sessions);
    const aovRest = div(rest.revenue, rest.keyEvents);
    list.add({
      ...common,
      id: "anomaly.zero-key-events.revenue-gap",
      label: `Venit neînregistrat estimat în zilele fără evenimente cheie (${when})`,
      value: gapSessions * (crRest / 100) * aovRest,
      unit: "ron",
      formula: `Sesiuni în acele zile × rata de conversie din restul lunii × AOV din restul lunii = ${show(gapSessions, "count")} × ${show(crRest, "percent", 2)} × ${show(aovRest, "ron")}`,
      source: `Export GA4 (ga4.csv), ${countNoun(gCur.length, "rând", "rânduri")}; ${periods.curRange}`,
      rows: gCur.length,
    });
  }

  const spikes = revenueSpikes(totalDaily.filter((d) => !gapSet.has(d.date)));
  if (spikes) {
    const spikeRows = gCur.filter((r) => spikes.days.includes(r.date)).length;
    const peak = roDate(spikes.peak);
    const common = {
      group: "anomaly" as const,
      period: "window" as const,
      seriesId: "daily.revenue",
      focus: spikes.peak,
      sample: [ga4Sample(["totalRevenue"], gCur.filter((r) => r.date === spikes.peak))],
    };
    const src = `Export GA4 (ga4.csv), ${countNoun(gCur.length, "rând", "rânduri")}; ${periods.curRange}`;
    const daysList = spikes.days.length > 3 ? roRange(spikes.days[0]!, spikes.days[spikes.days.length - 1]!) : spikes.days.map(roDate).join(", ");
    list.add({ ...common, id: "anomaly.revenue-spike.days", label: `Zile cu venit mult peste mediana zilnică a lunii (${daysList})`, value: spikes.days.length, unit: "days", formula: "Zilele cu venit peste 1,6 × mediana zilnică și peste mediana + 6 abateri robuste (MAD)", source: src, rows: spikeRows });
    list.add({ ...common, id: "anomaly.revenue-spike.peak", label: `Venit total în ziua de vârf, ${peak}`, value: spikes.peakRevenue, unit: "ron", formula: `Suma venitului total din ${peak}`, source: `Export GA4 (ga4.csv), ${countNoun(gCur.filter((r) => r.date === spikes.peak).length, "rând", "rânduri")}; ${peak}`, rows: gCur.filter((r) => r.date === spikes.peak).length });
    list.add({ ...common, id: "anomaly.revenue-spike.ratio", label: `Venitul din ${peak} față de mediana zilnică a lunii`, value: spikes.peakRevenue / spikes.medianRevenue, unit: "ratio", formula: `Venitul zilei de vârf / mediana venitului zilnic = ${show(spikes.peakRevenue, "ron")} / ${show(spikes.medianRevenue, "ron")}`, source: src, rows: gCur.length });
  }

  for (const c of campaigns) {
    const hadBefore = aPrev.some((r) => r.campaign === c.name);
    if (hadBefore || c.firstDay <= sheet.current.from || c.firstDay > sheet.current.to) continue;
    const rows = aCur.filter((r) => r.campaign === c.name);
    list.add({
      id: `anomaly.new-campaign.${c.code.toLowerCase()}`,
      label: `Campanie nouă: ${c.displayName} (${PLATFORM_LABEL[c.platform]}), activă din ${roDate(c.firstDay)}`,
      value: rows.length,
      unit: "days",
      group: "anomaly",
      period: "window",
      formula: `Zile cu cost în ${periods.curMonth}; în ${periods.prevMonth} campania nu a avut cost`,
      source: `Export costuri Google Ads și Meta Ads (ads.csv), ${countNoun(rows.length, "rând", "rânduri")}; ${roRange(c.firstDay, sheet.current.to)}; campanie = ${c.displayName}`,
      rows: rows.length,
      seriesId: "campaign.ad-cost",
      focus: c.displayName,
      sample: [adsSample(rows)],
    });
  }

  // A reference, not a measurement: "sub 1x" is how a report says a campaign loses money,
  // and every number in a sentence needs a fact, thresholds included.
  if (list.get("kpi.roas.cur")) {
    list.add({
      id: "kpi.roas.breakeven",
      label: "Pragul de rentabilitate al ROAS: venitul din campanie egal cu costul ei",
      value: 1,
      unit: "ratio",
      decimals: 0,
      group: "kpi",
      period: "current",
      formula: "ROAS = venit / cost; la 1x venitul acoperă exact costul anunțurilor, sub 1x campania aduce mai puțin decât costă",
      source: "Definiție, nu un calcul din date",
      rows: 0,
      seriesId: "campaign.roas",
    });
  }

  // --- Revenue decomposition (LMDI) ---------------------------------------
  const r0 = kPrev.g.revenue;
  const r1 = kCur.g.revenue;
  const parts = [
    { id: "decomp.sessions-effect", name: "Sesiuni", used: ["sessions"] as Ga4Column[], x0: kPrev.g.sessions, x1: kCur.g.sessions, show: (v: number) => show(v, "count") },
    { id: "decomp.cr-effect", name: "Rata de conversie", used: ["keyEvents", "sessions"] as Ga4Column[], x0: pct(kPrev.g.keyEvents, kPrev.g.sessions), x1: pct(kCur.g.keyEvents, kCur.g.sessions), show: (v: number) => show(v, "percent", 2) },
    { id: "decomp.aov-effect", name: "Valoarea medie a comenzii", used: ["totalRevenue", "keyEvents"] as Ga4Column[], x0: div(kPrev.g.revenue, kPrev.g.keyEvents), x1: div(kCur.g.revenue, kCur.g.keyEvents), show: (v: number) => show(v, "ron") },
  ];
  if (r0 > 0 && r1 > 0 && parts.every((p) => p.x0 > 0 && p.x1 > 0)) {
    const lmean = r1 === r0 ? r0 : (r1 - r0) / (Math.log(r1) - Math.log(r0));
    const src = `Export GA4 (ga4.csv), ${countNoun(gCur.length + gPrev.length, "rând", "rânduri")}; ${periods.bothRange}`;
    const rows = gCur.length + gPrev.length;
    const lshow = show(lmean, "ron");
    const method = "Descompunere logaritmică (LMDI): venit = sesiuni × rata de conversie × valoarea medie a comenzii; efectul unui factor = L(V1, V0) × ln(x1 / x0), unde L(a, b) = (a − b) / (ln a − ln b); cele trei efecte însumate dau exact variația venitului";
    list.add({
      id: "decomp.revenue-change",
      label: `Variația venitului total, ${periods.curMonth} față de ${periods.prevMonth}`,
      value: r1 - r0,
      unit: "ron",
      group: "decomposition",
      period: "change",
      formula: `${show(r1, "ron")} ${MINUS} ${show(r0, "ron")}`,
      source: src,
      rows,
      seriesId: "decomp.revenue",
      focus: "Total",
      sample: [ga4Sample(["totalRevenue"], gCur, gPrev)],
    });
    for (const p of parts) {
      list.add({
        id: p.id,
        label: `Efectul factorului „${p.name.toLowerCase()}” asupra variației venitului total`,
        value: lmean * Math.log(p.x1 / p.x0),
        unit: "ron",
        group: "decomposition",
        period: "change",
        formula: `${method}. Aici: ${lshow} × ln(${p.show(p.x1)} / ${p.show(p.x0)})`,
        source: src,
        rows,
        seriesId: "decomp.revenue",
        focus: p.name,
        sample: [ga4Sample(p.used, gCur, gPrev)],
      });
    }
  }

  // --- Promo windows from the client's calendar -----------------------------
  const prevDaily = dailyCounts(gPrev, prevDays);
  const prevAvgRevenue = prevDaily.reduce((s, d) => s + d.revenue, 0) / Math.max(1, prevDays.length);
  for (const w of sheet.windows) {
    if (w.from < sheet.current.from || w.to > sheet.current.to) continue;
    const range = roRange(w.from, w.to);
    const wRows = gCur.filter((r) => inRange(r.date, w));
    const wAgg = agg(wRows);
    const wDays = eachDay(w.from, w.to).length;
    const src = `Export GA4 (ga4.csv), ${countNoun(wRows.length, "rând", "rânduri")}; ${range}`;
    const common = { group: "kpi" as const, period: "window" as const, source: src, rows: wRows.length, seriesId: "daily.revenue", focus: w.from };
    const wSample = (...used: Ga4Column[]) => [ga4Sample(used, wRows)];
    const name = `${w.label} (${range})`;
    list.add({ ...common, id: `window.${w.id}.revenue`, label: `Venit total, ${name}`, value: wAgg.revenue, unit: "ron", formula: `Suma venitului total, ${range}`, sample: wSample("totalRevenue") });
    list.add({ ...common, id: `window.${w.id}.revenue-share`, label: `Ponderea în venitul total al lunii, ${name}`, value: pct(wAgg.revenue, kCur.g.revenue), unit: "percent", formula: `${show(wAgg.revenue, "ron")} / ${show(kCur.g.revenue, "ron")} × 100`, sample: wSample("totalRevenue") });
    list.add({ ...common, id: `window.${w.id}.sessions`, label: `Sesiuni, ${name}`, value: wAgg.sessions, unit: "count", formula: `Suma sesiunilor, ${range}`, sample: wSample("sessions") });
    list.add({ ...common, id: `window.${w.id}.cr`, label: `Rata de conversie, ${name}`, value: pct(wAgg.keyEvents, wAgg.sessions), unit: "percent", decimals: 2, formula: `${show(wAgg.keyEvents, "count")} / ${show(wAgg.sessions, "count")} × 100`, sample: wSample("sessions", "keyEvents") });
    list.add({ ...common, id: `window.${w.id}.aov`, label: `Valoarea medie a comenzii, ${name}`, value: div(wAgg.revenue, wAgg.keyEvents), unit: "ron", formula: `${show(wAgg.revenue, "ron")} / ${show(wAgg.keyEvents, "count")}`, sample: wSample("totalRevenue", "keyEvents") });
    list.add({
      ...common,
      id: `window.${w.id}.lift`,
      label: `Venitul zilnic mediu din ${name} față de media zilnică din ${periods.prevMonth}`,
      value: wAgg.revenue / wDays / prevAvgRevenue,
      unit: "ratio",
      formula: `(${show(wAgg.revenue, "ron")} / ${countNoun(wDays, "zi", "zile")}) / (${show(prevAvgRevenue * prevDays.length, "ron")} / ${countNoun(prevDays.length, "zi", "zile")})`,
      source: `Export GA4 (ga4.csv), ${countNoun(wRows.length + gPrev.length, "rând", "rânduri")}; ${range} și ${periods.prevRange}`,
      rows: wRows.length + gPrev.length,
      sample: [ga4Sample(["totalRevenue"], wRows, gPrev)],
    });
    list.add({ ...common, id: `window.${w.id}.rps`, label: `Venit pe sesiune, ${name}`, value: div(wAgg.revenue, wAgg.sessions), unit: "ron", formula: `${show(wAgg.revenue, "ron")} / ${show(wAgg.sessions, "count")}`, sample: wSample("totalRevenue", "sessions") });
    const rps = channels
      .map((ch) => ({ ch, a: agg(wRows.filter((r) => r.channel === ch)) }))
      .filter((x) => x.a.sessions >= 50)
      .map((x) => ({ ...x, v: x.a.revenue / x.a.sessions }));
    const top = rps.reduce<(typeof rps)[number] | null>((b, x) => (!b || x.v > b.v ? x : b), null);
    for (const x of rps) {
      list.add({
        id: `window.${w.id}.rps.${CHANNEL_SLUG[x.ch]}`,
        label: `Venit pe sesiune, canal ${CHANNEL_RO[x.ch]}, ${name}${x === top ? "; cel mai mare dintre canale" : ""}`,
        value: x.v,
        unit: "ron",
        group: "channel",
        period: "window",
        formula: `${show(x.a.revenue, "ron")} / ${show(x.a.sessions, "count")}`,
        source: `${src}; canal = ${CHANNEL_RO[x.ch]}`,
        rows: x.a.rows,
        seriesId: `channel.rps.${w.id}`,
        focus: CHANNEL_SHORT_RO[x.ch],
        sample: [ga4Sample(["totalRevenue", "sessions"], wRows.filter((r) => r.channel === x.ch))],
      });
    }
  }

  return { facts: list.facts, series: buildSeries(data, { gCur, gPrev, aCur, aPrev, curDays, prevDays, channels, devices, campaigns, list }), campaigns, focus: list.focus };
}

// --- Series for charts -------------------------------------------------------

interface SeriesInput {
  gCur: Ga4Row[];
  gPrev: Ga4Row[];
  aCur: AdRow[];
  aPrev: AdRow[];
  curDays: string[];
  prevDays: string[];
  channels: Channel[];
  devices: Device[];
  campaigns: CampaignInfo[];
  list: FactList;
}

const whole = (v: number) => Math.round(v);
const two = (v: number) => Math.round(v * 100) / 100;
const one = (v: number) => Math.round(v * 10) / 10;

function buildSeries(data: ClientData, s: SeriesInput): Series[] {
  const { sheet } = data;
  const curMonth = roMonth(sheet.current.from);
  const prevMonth = roMonth(sheet.previous.from);
  const vs = `${curMonth} față de ${prevMonth}`;
  const out: Series[] = [];
  const dCur = dailyCounts(s.gCur, s.curDays);
  // The previous month is aligned by day of the month: point i of each array is day i + 1.
  const dPrev = dailyCounts(s.gPrev, s.prevDays).slice(0, s.curDays.length);
  out.push({ id: "daily.revenue", label: `Venit total pe zile, ${vs} (RON)`, kind: "daily", unit: "ron", points: dCur.map((d) => ({ x: d.date, y: whole(d.revenue) })), compare: dPrev.map((d) => ({ x: d.date, y: whole(d.revenue) })) });
  out.push({ id: "daily.sessions", label: `Sesiuni pe zile, ${vs}`, kind: "daily", unit: "count", points: dCur.map((d) => ({ x: d.date, y: d.sessions })), compare: dPrev.map((d) => ({ x: d.date, y: d.sessions })) });
  for (const dev of s.devices) {
    const c = dailyCounts(s.gCur.filter((r) => r.device === dev), s.curDays);
    const p = dailyCounts(s.gPrev.filter((r) => r.device === dev), s.prevDays).slice(0, s.curDays.length);
    const cr = (d: DayCounts) => (d.sessions > 0 ? two((d.keyEvents / d.sessions) * 100) : 0);
    out.push({ id: `device.cr.daily.${dev}`, label: `Rata de conversie ${DEVICE_ON[dev]} pe zile, ${vs} (%)`, kind: "daily", unit: "percent", points: c.map((d) => ({ x: d.date, y: cr(d) })), compare: p.map((d) => ({ x: d.date, y: cr(d) })) });
  }
  const byChannel = (rows: readonly Ga4Row[], ch: Channel) => agg(rows.filter((r) => r.channel === ch));
  const cat = (points: SeriesPoint[], compare: SeriesPoint[] | null) => ({ points, compare });
  out.push({
    id: "channel.sessions",
    label: `Sesiuni pe canale, ${vs}`,
    kind: "categorical",
    unit: "count",
    ...cat(
      s.channels.map((ch) => ({ x: CHANNEL_SHORT_RO[ch], y: byChannel(s.gCur, ch).sessions })),
      s.channels.map((ch) => ({ x: CHANNEL_SHORT_RO[ch], y: byChannel(s.gPrev, ch).sessions })),
    ),
  });
  out.push({
    id: "channel.revenue",
    label: `Venit total pe canale, ${vs} (RON)`,
    kind: "categorical",
    unit: "ron",
    ...cat(
      s.channels.map((ch) => ({ x: CHANNEL_SHORT_RO[ch], y: whole(byChannel(s.gCur, ch).revenue) })),
      s.channels.map((ch) => ({ x: CHANNEL_SHORT_RO[ch], y: whole(byChannel(s.gPrev, ch).revenue) })),
    ),
  });
  const roasOf = (rows: readonly Ga4Row[], ads: readonly AdRow[], name: string) => {
    const cost = ads.filter((r) => r.campaign === name).reduce((t, r) => t + r.cost, 0);
    return cost > 0 ? one(agg(rows.filter((r) => r.campaign === name)).revenue / cost) : 0;
  };
  const live = s.campaigns.filter((c) => s.aCur.some((r) => r.campaign === c.name));
  out.push({
    id: "campaign.roas",
    label: `ROAS pe campanii, ${vs}`,
    kind: "categorical",
    unit: "ratio",
    ...cat(
      live.map((c) => ({ x: c.displayName, y: roasOf(s.gCur, s.aCur, c.name) })),
      live.map((c) => ({ x: c.displayName, y: roasOf(s.gPrev, s.aPrev, c.name) })),
    ),
  });
  const costOf = (ads: readonly AdRow[], name: string) => whole(ads.filter((r) => r.campaign === name).reduce((t, r) => t + r.cost, 0));
  out.push({
    id: "campaign.ad-cost",
    label: `Costul anunțurilor pe campanii, ${vs} (RON)`,
    kind: "categorical",
    unit: "ron",
    ...cat(
      live.map((c) => ({ x: c.displayName, y: costOf(s.aCur, c.name) })),
      live.map((c) => ({ x: c.displayName, y: costOf(s.aPrev, c.name) })),
    ),
  });
  for (const w of sheet.windows) {
    const wRows = s.gCur.filter((r) => inRange(r.date, w));
    const ids = s.channels.filter((ch) => s.list.get(`window.${w.id}.rps.${CHANNEL_SLUG[ch]}`));
    if (!ids.length) continue;
    const rps = (rows: readonly Ga4Row[], ch: Channel) => {
      const a = byChannel(rows, ch);
      return a.sessions > 0 ? two(a.revenue / a.sessions) : 0; // same precision as its facts ("22,99 RON")
    };
    out.push({
      id: `channel.rps.${w.id}`,
      label: `Venit pe sesiune pe canale, ${w.label} (${roRange(w.from, w.to)}) față de ${prevMonth} (RON)`,
      kind: "categorical",
      unit: "ron",
      ...cat(
        ids.map((ch) => ({ x: CHANNEL_SHORT_RO[ch], y: rps(wRows, ch) })),
        ids.map((ch) => ({ x: CHANNEL_SHORT_RO[ch], y: rps(s.gPrev, ch) })),
      ),
    });
  }
  const decomp = ["decomp.revenue-change", "decomp.sessions-effect", "decomp.cr-effect", "decomp.aov-effect"].map((id) => s.list.get(id));
  if (decomp.every(Boolean)) {
    const [total, ses, cr, aov] = decomp as Fact[];
    out.push({
      id: "decomp.revenue",
      label: `Variația venitului total pe factori, ${vs} (RON)`,
      kind: "categorical",
      unit: "ron",
      points: [
        { x: "Sesiuni", y: whole(ses!.value) },
        { x: "Rata de conversie", y: whole(cr!.value) },
        { x: "Valoarea medie a comenzii", y: whole(aov!.value) },
        { x: "Total", y: whole(total!.value) },
      ],
      compare: null,
    });
  }
  return out;
}
