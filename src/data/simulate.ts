// Turns a shop profile into the two exports an agency gets: GA4 sessions by day,
// channel, device and campaign, and ad spend by campaign and day. Every planted
// finding is a parameter of the profile, so the answer key knows exactly what to expect.

import { describeCampaigns, type CampaignInfo } from "./campaigns.js";
import { daysBetween, eachDay, weekday } from "./dates.js";
import { Rng } from "./rng.js";
import { DEVICES, NO_CAMPAIGN, type AdRow, type Channel, type ClientData, type ClientSheet, type Device, type Ga4Row, type Platform } from "./types.js";

export interface ChannelSpec {
  channel: Channel;
  /** Share of the previous month's sessions, before normalisation. */
  share: number;
  /** Conversion rate, engagement and basket against the device base. */
  cr: number;
  engagement: number;
  aov: number;
  /** Above 1: more mobile traffic than the shop average; below 1: more desktop. */
  mobileBias: number;
  /** How much of a promo lift the channel gets: paid and email follow it, organic search less. */
  promoResponse: number;
  /** Sessions in the current month against the previous one (1 = no change). */
  current: number;
  /** Extra sessions and conversion during promo days (newsletters with codes). */
  promoSessions?: number;
  promoCr?: number;
}

export interface CampaignSpec {
  name: string;
  platform: Platform;
  channel: Channel;
  /** Share of its channel's sessions, before normalisation. */
  weight: number;
  /** ROAS the previous month is calibrated to; it sets the cost per click. */
  roas: number;
  /** Conversion rate against its channel. */
  cr: number;
  /** Conversion rate in the current month against the previous one: ROAS up or down. */
  currentCr: number;
  /** Sessions in the current month against the previous one (budget change). */
  currentWeight?: number;
  /** Cost per click in the current month against the previous one: spend up without revenue. */
  currentCpc?: number;
  start?: string;
  end?: string;
  /** Click-through rate, for the impressions column. */
  ctr: number;
}

export interface DayShape {
  sessions: number;
  cr: number;
  aov: number;
  cpc: number;
  /** 0 to 1: how much of a promo day this is. */
  promo: number;
}

export const FLAT_DAY: DayShape = { sessions: 1, cr: 1, aov: 1, cpc: 1, promo: 0 };

export interface ShopProfile {
  sheet: ClientSheet;
  previousSessions: number;
  deviceShare: Record<Device, number>;
  /** Base conversion rate per device, in percent. */
  deviceCr: Record<Device, number>;
  deviceEngagement: Record<Device, number>;
  deviceAov: Record<Device, number>;
  /** Base average order value, RON. */
  aov: number;
  channels: ChannelSpec[];
  campaigns: CampaignSpec[];
  /** Session factors, Monday to Sunday. */
  weekdays: number[];
  day: (iso: string) => DayShape;
  /** Planted change points: a device's conversion rate times a factor from a date. */
  deviceCrShifts: { device: Device; from: string; factor: number }[];
  /** Planted basket change from a date. */
  aovShift: { from: string; factor: number } | null;
  /** Planted tracking gap: days with no key events at all. */
  zeroDays: string[];
  noise: { sessions: number; cr: number; aov: number };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function deviceSplit(p: ShopProfile, bias: number): Record<Device, number> {
  const raw: Record<Device, number> = {
    mobile: p.deviceShare.mobile * bias,
    desktop: p.deviceShare.desktop / bias,
    tablet: p.deviceShare.tablet,
  };
  const total = raw.mobile + raw.desktop + raw.tablet;
  return { mobile: raw.mobile / total, desktop: raw.desktop / total, tablet: raw.tablet / total };
}

const active = (c: CampaignSpec, d: string) => (!c.start || d >= c.start) && (!c.end || d <= c.end);

export function simulate(p: ShopProfile): ClientData {
  const rng = new Rng(p.sheet.seed);
  const { previous, current } = p.sheet;
  const days = eachDay(previous.from, current.to);
  const prevDays = daysBetween(previous.from, previous.to) + 1;
  const baseDaily = p.previousSessions / prevDays;
  const shareTotal = p.channels.reduce((s, c) => s + c.share, 0);
  const ga4: Ga4Row[] = [];
  const ads: AdRow[] = [];
  const zero = new Set(p.zeroDays);

  // Cost per click per campaign, calibrated so the previous month lands near its ROAS.
  const cpc = new Map<string, number>();
  for (const k of p.campaigns) {
    const ch = p.channels.find((c) => c.channel === k.channel);
    if (!ch) throw new Error(`campaign ${k.name} sits on channel ${k.channel}, which the profile lacks`);
    const split = deviceSplit(p, ch.mobileBias);
    let conv = 0;
    let rev = 0;
    for (const d of DEVICES) {
      const c = split[d] * (p.deviceCr[d] / 100) * ch.cr * k.cr;
      conv += c;
      rev += c * p.aov * p.deviceAov[d] * ch.aov;
    }
    cpc.set(k.name, rev / k.roas);
    if (conv <= 0) throw new Error(`campaign ${k.name} converts nothing`);
  }

  for (const d of days) {
    const isCurrent = d >= current.from;
    const shape = p.day(d);
    const wd = p.weekdays[weekday(d)] ?? 1;
    const dayNoise = rng.fork(`day:${d}`);
    for (const ch of p.channels) {
      const promoLift = 1 + (shape.sessions - 1) * ch.promoResponse;
      const promoExtra = ch.promoSessions ? 1 + (ch.promoSessions - 1) * shape.promo : 1;
      const channelDaily = baseDaily * (ch.share / shareTotal) * wd * promoLift * promoExtra * (isCurrent ? ch.current : 1);
      const split = deviceSplit(p, ch.mobileBias);
      const campaigns = p.campaigns.filter((k) => k.channel === ch.channel);
      const weightTotal = campaigns.reduce((s, k) => s + k.weight, 0);
      const units: { campaign: CampaignSpec | null; expected: number }[] = campaigns.length
        ? campaigns.filter((k) => active(k, d)).map((k) => ({ campaign: k, expected: channelDaily * (k.weight / weightTotal) * (isCurrent ? (k.currentWeight ?? 1) : 1) }))
        : [{ campaign: null, expected: channelDaily }];
      for (const u of units) {
        let unitSessions = 0;
        for (const dev of DEVICES) {
          const sessions = Math.round(u.expected * split[dev] * dayNoise.lognormal(p.noise.sessions));
          if (sessions <= 0) continue;
          unitSessions += sessions;
          const engagement = Math.min(0.95, Math.max(0.05, p.deviceEngagement[dev] * ch.engagement * dayNoise.lognormal(0.03)));
          const shift = p.deviceCrShifts.filter((s) => s.device === dev && d >= s.from).reduce((m, s) => m * s.factor, 1);
          const promoCr = ch.promoCr ? 1 + (ch.promoCr - 1) * shape.promo : 1;
          const k = u.campaign;
          const campaignCr = k ? k.cr * (isCurrent ? k.currentCr : 1) : 1;
          const crPct = p.deviceCr[dev] * ch.cr * campaignCr * shape.cr * shift * promoCr * dayNoise.lognormal(p.noise.cr);
          const keyEvents = zero.has(d) ? 0 : dayNoise.poisson((sessions * crPct) / 100);
          const aovShift = p.aovShift && d >= p.aovShift.from ? p.aovShift.factor : 1;
          const basket = p.aov * p.deviceAov[dev] * ch.aov * shape.aov * aovShift;
          // The sum of n order values: its spread shrinks with the number of orders.
          const sigma = p.noise.aov / Math.sqrt(Math.max(1, keyEvents));
          const revenue = keyEvents > 0 ? round2(keyEvents * basket * Math.exp(sigma * dayNoise.normal() - (sigma * sigma) / 2)) : 0;
          ga4.push({
            date: d,
            channel: ch.channel,
            device: dev,
            campaign: k ? k.name : NO_CAMPAIGN,
            sessions,
            engagedSessions: Math.min(sessions, Math.round(sessions * engagement)),
            keyEvents,
            revenue,
          });
        }
        const k = u.campaign;
        if (k && unitSessions > 0) {
          const clicks = Math.round(unitSessions * dayNoise.float(1.04, 1.14));
          const cost = round2(unitSessions * (cpc.get(k.name) ?? 1) * shape.cpc * (isCurrent ? (k.currentCpc ?? 1) : 1) * dayNoise.lognormal(0.06));
          ads.push({ date: d, platform: k.platform, campaign: k.name, cost, clicks, impressions: Math.round(clicks / (k.ctr * dayNoise.lognormal(0.08))) });
        }
      }
    }
  }
  return { sheet: p.sheet, ga4, ads };
}

/** Campaign codes as the pipeline will assign them, for answer keys. */
export function campaignIndex(data: ClientData): Map<string, CampaignInfo> {
  const list = describeCampaigns(data.ga4, data.ads, [data.sheet.name, ...data.sheet.brandVariants]);
  return new Map(list.map((c) => [c.name, c]));
}

