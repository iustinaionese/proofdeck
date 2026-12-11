// The 20 eval clients: fictional shops with 2-3 planted findings each, from a library,
// on top of ordinary day-to-day noise. Code plants every finding, so it also writes the
// answer key: the fact ids that prove each one. The facts engine must produce them.

import { roDate } from "./dates.js";
import { Rng } from "./rng.js";
import { campaignIndex, FLAT_DAY, simulate, type CampaignSpec, type ChannelSpec, type ShopProfile } from "./simulate.js";
import type { AnswerKeyFinding, Channel, ClientData, Device, FindingKind } from "./types.js";
import { CHANNEL_RO, CHANNEL_SLUG, DEVICE_ON } from "../facts/labels.js";

export const EVAL_SEED = 20261211;

interface Shop {
  name: string;
  industry: string;
  aov: number;
  /** Shop-wide conversion rate, percent. */
  cr: number;
  /** A product word for campaign names, without diacritics, as account managers write them. */
  category: string;
}

const SHOPS: Shop[] = [
  { name: "Moda Aurora", industry: "Magazin online de modă pentru femei", aov: 230, cr: 1.6, category: "Rochii" },
  { name: "Volt Electro", industry: "Magazin online de electronice și electrocasnice", aov: 860, cr: 1.1, category: "Televizoare" },
  { name: "Natura Beauty", industry: "Magazin online de cosmetice", aov: 165, cr: 2.4, category: "Ingrijire" },
  { name: "Prieten Pet", industry: "Magazin online pentru animale de companie", aov: 190, cr: 2.6, category: "Hrana" },
  { name: "Arena Sport", industry: "Magazin online de articole sportive", aov: 310, cr: 1.5, category: "Fitness" },
  { name: "Pagina Books", industry: "Librărie online", aov: 115, cr: 2.2, category: "Carti" },
  { name: "Gradina Verde", industry: "Magazin online de grădină și bricolaj", aov: 260, cr: 1.4, category: "Unelte" },
  { name: "Bebe Mic", industry: "Magazin online pentru copii și bebeluși", aov: 235, cr: 2.0, category: "Carucioare" },
  { name: "Ceas Fin", industry: "Magazin online de ceasuri și bijuterii", aov: 640, cr: 0.9, category: "Ceasuri" },
  { name: "Bio Gusturi", industry: "Magazin online de produse alimentare bio", aov: 175, cr: 2.8, category: "Bio" },
  { name: "Piese Rapid", industry: "Magazin online de piese auto", aov: 345, cr: 1.7, category: "Piese" },
  { name: "Optica Clar", industry: "Magazin online de ochelari și lentile", aov: 520, cr: 1.2, category: "Rame" },
  { name: "Zambet Jucarii", industry: "Magazin online de jucării", aov: 185, cr: 1.9, category: "Jucarii" },
  { name: "Vinoteca Dealu", industry: "Magazin online de vinuri", aov: 265, cr: 2.1, category: "Vinuri" },
  { name: "Farma Lumen", industry: "Farmacie online cu produse fără rețetă", aov: 145, cr: 3.0, category: "Vitamine" },
  { name: "Pas Usor", industry: "Magazin online de încălțăminte", aov: 285, cr: 1.5, category: "Sneakers" },
  { name: "Birou Pro", industry: "Magazin online de mobilier de birou", aov: 1150, cr: 0.8, category: "Scaune" },
  { name: "Roata Urbana", industry: "Magazin online de biciclete și accesorii", aov: 1400, cr: 0.7, category: "Biciclete" },
  { name: "Cafea Aroma", industry: "Magazin online de cafea și espressoare", aov: 215, cr: 2.3, category: "Espressoare" },
  { name: "Gadget Nod", industry: "Magazin online de accesorii pentru telefoane", aov: 95, cr: 2.0, category: "Huse" },
];

const KINDS: FindingKind[] = [
  "device_cr_drop",
  "channel_traffic_drop",
  "channel_traffic_rise",
  "campaign_roas_up",
  "campaign_roas_down",
  "aov_shift",
  "spend_up_no_revenue",
  "tracking_gap",
  "new_campaign",
];

/** A planted finding before the data exists: what to change, and how to name it afterwards. */
type Plant =
  | { kind: "device_cr_drop"; device: Device; from: string; factor: number }
  | { kind: "channel_traffic_drop" | "channel_traffic_rise"; channel: Channel; factor: number }
  | { kind: "campaign_roas_up" | "campaign_roas_down"; campaign: string; factor: number }
  | { kind: "aov_shift"; factor: number }
  | { kind: "spend_up_no_revenue"; campaign: string; factor: number }
  | { kind: "tracking_gap"; days: string[] }
  | { kind: "new_campaign"; campaign: string; from: string };

export interface EvalScenario {
  data: ClientData;
  answerKey: AnswerKeyFinding[];
}

const nov = (day: number) => `2026-11-${String(day).padStart(2, "0")}`;
const glued = (name: string) => name.replace(/\s+/g, "");

function baseProfile(i: number, shop: Shop, r: Rng): ShopProfile {
  const brand = glued(shop.name);
  const mobile = r.float(0.62, 0.76);
  const tablet = 0.02;
  // Enough traffic that a planted conversion drop shows in daily data (about 30 mobile
  // purchases a day at the lowest mobile share): low-conversion shops get more sessions.
  const minSessions = (30 * 31) / (0.62 * 0.78 * (shop.cr / 100));
  const sessions = Math.round(Math.max(r.int(110_000, 300_000), minSessions) / 1000) * 1000;
  const channels: ChannelSpec[] = [
    { channel: "Organic Search", share: r.float(0.25, 0.33), cr: r.float(0.95, 1.08), engagement: 1, aov: 1, mobileBias: 1, promoResponse: 0, current: r.float(0.95, 1.06) },
    { channel: "Direct", share: r.float(0.15, 0.2), cr: r.float(1.1, 1.25), engagement: 1.05, aov: 1.03, mobileBias: 0.95, promoResponse: 0, current: r.float(0.96, 1.06) },
    { channel: "Paid Search", share: r.float(0.12, 0.16), cr: 1.1, engagement: 0.98, aov: 1, mobileBias: 1, promoResponse: 0, current: r.float(0.97, 1.05) },
    { channel: "Paid Social", share: r.float(0.1, 0.14), cr: 0.55, engagement: 0.8, aov: 0.92, mobileBias: 1.2, promoResponse: 0, current: r.float(0.97, 1.05) },
    { channel: "Email", share: r.float(0.04, 0.07), cr: r.float(1.3, 1.6), engagement: 1.2, aov: 1.05, mobileBias: 0.85, promoResponse: 0, current: r.float(0.95, 1.06) },
    { channel: "Referral", share: r.float(0.03, 0.06), cr: 0.9, engagement: 1, aov: 1, mobileBias: 0.9, promoResponse: 0, current: r.float(0.95, 1.06) },
  ];
  if (r.chance(0.6)) channels.push({ channel: "Cross-network", share: r.float(0.07, 0.1), cr: 0.95, engagement: 0.92, aov: 0.98, mobileBias: 1.08, promoResponse: 0, current: r.float(0.97, 1.05) });
  if (r.chance(0.7)) channels.push({ channel: "Organic Social", share: r.float(0.03, 0.05), cr: 0.45, engagement: 0.85, aov: 0.95, mobileBias: 1.2, promoResponse: 0, current: r.float(0.95, 1.06) });
  if (r.chance(0.5)) channels.push({ channel: "AI Assistant", share: r.float(0.004, 0.009), cr: 1.5, engagement: 1.25, aov: 1.05, mobileBias: 0.8, promoResponse: 0, current: r.float(1.05, 1.25) });
  const cat = shop.category;
  const campaigns: CampaignSpec[] = [
    { name: `${brand}_Brand_Search`, platform: "google_ads", channel: "Paid Search", weight: 0.35, roas: r.float(9, 14), cr: 1.8, currentCr: 1, ctr: 0.11 },
    { name: `Search_${cat}_Generic`, platform: "google_ads", channel: "Paid Search", weight: 0.65, roas: r.float(2.8, 4.5), cr: 0.8, currentCr: r.float(0.95, 1.05), ctr: 0.04 },
    { name: `Meta_Prospecting_${cat}`, platform: "meta_ads", channel: "Paid Social", weight: 0.6, roas: r.float(1.5, 2.6), cr: 0.75, currentCr: r.float(0.95, 1.05), ctr: 0.009 },
    { name: r.chance(0.5) ? `${brand}_Retargeting` : `Meta_Retargeting_${cat}`, platform: "meta_ads", channel: "Paid Social", weight: 0.4, roas: r.float(3.5, 6), cr: 1.6, currentCr: r.float(0.95, 1.05), ctr: 0.014 },
  ];
  if (channels.some((c) => c.channel === "Cross-network")) {
    campaigns.push({ name: `PMax_${cat}`, platform: "google_ads", channel: "Cross-network", weight: 1, roas: r.float(2.6, 4.5), cr: 0.85, currentCr: r.float(0.95, 1.05), ctr: 0.012 });
  }
  const pseudonymLetter = String.fromCharCode("B".charCodeAt(0) + i);
  return {
    sheet: {
      id: `s${String(i + 1).padStart(2, "0")}`,
      name: shop.name,
      pseudonym: `Clientul ${pseudonymLetter}`,
      brandVariants: [brand, `${brand.toLowerCase()}.ro`],
      industry: shop.industry,
      audience: "Directorul de marketing al clientului",
      goal: "Mai multe comenzi, la un cost de achiziție stabil.",
      current: { from: "2026-11-01", to: "2026-11-30" },
      previous: { from: "2026-10-01", to: "2026-10-31" },
      windows: [],
      seed: EVAL_SEED * 100 + i,
    },
    previousSessions: sessions,
    deviceShare: { mobile, desktop: 1 - mobile - tablet, tablet },
    deviceCr: { mobile: shop.cr * 0.78, desktop: shop.cr * 1.55, tablet: shop.cr * 1.05 },
    deviceEngagement: { mobile: r.float(0.52, 0.6), desktop: r.float(0.64, 0.72), tablet: 0.6 },
    deviceAov: { mobile: 0.95, desktop: 1.1, tablet: 1 },
    aov: shop.aov,
    channels,
    campaigns,
    weekdays: [1.03, 1.01, 1, 0.99, 0.95, 0.92, 1.1].map((w) => w * r.float(0.97, 1.03)),
    day: () => FLAT_DAY,
    deviceCrShifts: [],
    aovShift: null,
    zeroDays: [],
    noise: { sessions: 0.07, cr: 0.05, aov: 0.3 },
  };
}

/** Expected key events per day on a device, to know whether a planted drop is measurable. */
function deviceEventsPerDay(p: ShopProfile, d: Device): number {
  return (p.previousSessions / 31) * p.deviceShare[d] * (p.deviceCr[d] / 100);
}

/** Picks 2-3 findings, trying the kinds in the given order and skipping those the shop cannot show. */
function choosePlants(p: ShopProfile, r: Rng, kinds: readonly FindingKind[]): Plant[] {
  const count = r.pick([2, 3, 3]);
  const plants: Plant[] = [];
  const usedCampaigns = new Set<string>();
  const usedChannels = new Set<Channel>();
  const freeChannels = () => (["Organic Search", "Direct", "Email", "Referral"] as Channel[]).filter((c) => !usedChannels.has(c) && p.channels.some((x) => x.channel === c));
  // Campaigns a planted change can sit on: not the brand ones, which rarely swing.
  const freeCampaigns = () => p.campaigns.filter((c) => !c.name.includes("_Brand_") && !usedCampaigns.has(c.name) && !c.start).map((c) => c.name);
  let dropFrom: number | null = null;
  for (const kind of kinds) {
    if (plants.length >= count) break;
    switch (kind) {
      case "device_cr_drop": {
        const device: Device = deviceEventsPerDay(p, "desktop") >= 28 && r.chance(0.25) ? "desktop" : "mobile";
        if (deviceEventsPerDay(p, device) < 24) break;
        dropFrom = r.int(10, 18);
        plants.push({ kind, device, from: nov(dropFrom), factor: r.float(0.5, 0.6) });
        break;
      }
      case "channel_traffic_drop":
      case "channel_traffic_rise": {
        const options = freeChannels();
        if (!options.length) break;
        const channel = r.pick(options);
        usedChannels.add(channel);
        plants.push({ kind, channel, factor: kind === "channel_traffic_drop" ? r.float(0.58, 0.7) : r.float(1.5, 1.85) });
        break;
      }
      case "campaign_roas_up":
      case "campaign_roas_down":
      case "spend_up_no_revenue": {
        const options = freeCampaigns();
        if (!options.length) break;
        const campaign = r.pick(options);
        usedCampaigns.add(campaign);
        const factor = kind === "campaign_roas_up" ? r.float(1.9, 2.4) : kind === "campaign_roas_down" ? r.float(0.42, 0.55) : r.float(1.8, 2.2);
        plants.push({ kind, campaign, factor } as Plant);
        break;
      }
      case "aov_shift":
        plants.push({ kind, factor: r.chance(0.5) ? r.float(1.2, 1.3) : r.float(0.75, 0.82) });
        break;
      case "tracking_gap": {
        let day = r.int(5, 26);
        // Keep the gap away from a planted drop, so each finding stays readable on its own.
        if (dropFrom !== null && Math.abs(day - dropFrom) < 4) day = dropFrom > 15 ? dropFrom - 6 : dropFrom + 6;
        const len = r.pick([1, 2]);
        plants.push({ kind, days: Array.from({ length: len }, (_, k) => nov(day + k)) });
        break;
      }
      case "new_campaign": {
        const meta = r.chance(0.5);
        const cat = p.campaigns[1]!.name.split("_")[1]!;
        plants.push({ kind, campaign: meta ? `Meta_Lansare_${cat}` : `Search_Lansare_${cat}`, from: nov(r.int(9, 19)) });
        break;
      }
    }
  }
  // A tracking gap chosen before the drop is moved away from it as well.
  const gap = plants.find((x) => x.kind === "tracking_gap");
  if (gap && gap.kind === "tracking_gap" && dropFrom !== null) {
    const start = Number(gap.days[0]!.slice(8));
    if (Math.abs(start - dropFrom) < 4) {
      const moved = dropFrom > 15 ? dropFrom - 7 : dropFrom + 6;
      gap.days = gap.days.map((_, k) => nov(moved + k));
    }
  }
  return plants;
}

function applyPlants(p: ShopProfile, plants: readonly Plant[], r: Rng): ShopProfile {
  const out: ShopProfile = { ...p, channels: p.channels.map((c) => ({ ...c })), campaigns: p.campaigns.map((c) => ({ ...c })), deviceCrShifts: [...p.deviceCrShifts], zeroDays: [...p.zeroDays] };
  for (const pl of plants) {
    switch (pl.kind) {
      case "device_cr_drop":
        out.deviceCrShifts.push({ device: pl.device, from: pl.from, factor: pl.factor });
        break;
      case "channel_traffic_drop":
      case "channel_traffic_rise":
        out.channels.find((c) => c.channel === pl.channel)!.current = pl.factor;
        break;
      case "campaign_roas_up":
      case "campaign_roas_down":
        out.campaigns.find((c) => c.name === pl.campaign)!.currentCr = pl.factor;
        break;
      case "spend_up_no_revenue":
        out.campaigns.find((c) => c.name === pl.campaign)!.currentCpc = pl.factor;
        break;
      case "aov_shift":
        out.aovShift = { from: out.sheet.current.from, factor: pl.factor };
        break;
      case "tracking_gap":
        out.zeroDays.push(...pl.days);
        break;
      case "new_campaign": {
        const meta = pl.campaign.startsWith("Meta_");
        out.campaigns.push({
          name: pl.campaign,
          platform: meta ? "meta_ads" : "google_ads",
          channel: meta ? "Paid Social" : "Paid Search",
          weight: 0.3,
          roas: r.float(1.8, 3.5),
          cr: meta ? 0.8 : 0.9,
          currentCr: 1,
          start: pl.from,
          ctr: meta ? 0.01 : 0.04,
        });
        break;
      }
    }
  }
  return out;
}

function answerKey(plants: readonly Plant[], data: ClientData): AnswerKeyFinding[] {
  const campaigns = campaignIndex(data);
  const camp = (name: string) => {
    const c = campaigns.get(name);
    if (!c) throw new Error(`planted campaign ${name} has no spend in the generated data`);
    return c;
  };
  return plants.map((pl, i): AnswerKeyFinding => {
    const id = `P${i + 1}`;
    switch (pl.kind) {
      case "device_cr_drop": {
        const a = `anomaly.${pl.device}-cr-drop`;
        return {
          id,
          kind: pl.kind,
          label: `Rata de conversie ${DEVICE_ON[pl.device]} scade din ${roDate(pl.from)}`,
          factIds: [a, `${a}.revenue-at-risk`, `${a}.before`, `${a}.after`, `${a}.pp`, `device.${pl.device}.cr.delta`, `device.${pl.device}.cr.delta-rel`],
        };
      }
      case "channel_traffic_drop":
      case "channel_traffic_rise": {
        const slug = CHANNEL_SLUG[pl.channel];
        return {
          id,
          kind: pl.kind,
          label: `Sesiunile din canalul ${CHANNEL_RO[pl.channel]} ${pl.kind === "channel_traffic_drop" ? "scad" : "cresc"} față de octombrie`,
          factIds: [`channel.${slug}.sessions.delta`, `channel.${slug}.revenue.delta`],
        };
      }
      case "campaign_roas_up":
      case "campaign_roas_down": {
        const c = camp(pl.campaign);
        const k = c.code.toLowerCase();
        return { id, kind: pl.kind, label: `ROAS în ${pl.kind === "campaign_roas_up" ? "creștere" : "scădere"} puternică: ${c.pseudonym}`, factIds: [`campaign.${k}.roas.delta`, `campaign.${k}.roas.prev`] };
      }
      case "spend_up_no_revenue": {
        const c = camp(pl.campaign);
        const k = c.code.toLowerCase();
        return { id, kind: pl.kind, label: `Cost în creștere, fără venit în plus: ${c.pseudonym}`, factIds: [`campaign.${k}.ad-cost.delta`, `campaign.${k}.roas.delta`] };
      }
      case "aov_shift":
        return { id, kind: pl.kind, label: `Valoarea medie a comenzii ${pl.factor > 1 ? "crește" : "scade"} din noiembrie`, factIds: ["kpi.aov.delta", "decomp.aov-effect"] };
      case "tracking_gap":
        return {
          id,
          kind: pl.kind,
          label: `Măsurarea se oprește: zile fără evenimente cheie (${pl.days.map(roDate).join(", ")})`,
          factIds: ["anomaly.zero-key-events", "anomaly.zero-key-events.sessions"],
        };
      case "new_campaign": {
        const c = camp(pl.campaign);
        const k = c.code.toLowerCase();
        return { id, kind: pl.kind, label: `Campanie nouă din ${roDate(c.firstDay)}: ${c.pseudonym}`, factIds: [`anomaly.new-campaign.${k}`, `campaign.${k}.ad-cost.cur`, `campaign.${k}.roas.cur`] };
      }
    }
  });
}

export function generateScenarios(seed = EVAL_SEED): EvalScenario[] {
  const root = new Rng(seed);
  // The kinds are dealt in turn from one shuffled order, so every kind gets several cases.
  const order = root.fork("kinds").sample(KINDS, KINDS.length);
  let dealt = 0;
  return SHOPS.map((shop, i) => {
    const r = root.fork(`scenario:${i}`);
    const base = baseProfile(i, shop, r.fork("profile"));
    const at = dealt % order.length;
    const plants = choosePlants(base, r.fork("plants"), [...order.slice(at), ...order.slice(0, at)]);
    dealt += plants.length;
    const data = simulate(applyPlants(base, plants, r.fork("apply")));
    return { data, answerKey: answerKey(plants, data) };
  });
}
