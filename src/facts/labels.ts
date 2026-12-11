// Romanian names for everything a fact label, a chart or the deck shows.
// GA4 terms follow Google's Romanian help center (docs/research/tech.md, section 3);
// channel ids in fact ids are stable English slugs.

import type { Channel, Device } from "../data/types.js";

export const CHANNEL_SLUG: Record<Channel, string> = {
  "Organic Search": "organic-search",
  Direct: "direct",
  "Paid Search": "paid-search",
  "Cross-network": "cross-network",
  "Paid Social": "paid-social",
  Email: "email",
  Referral: "referral",
  "Organic Social": "organic-social",
  "Paid Shopping": "paid-shopping",
  "AI Assistant": "ai-assistant",
};

/** GA4's Romanian names for the default channel groups. */
export const CHANNEL_RO: Record<Channel, string> = {
  "Organic Search": "Căutare organică",
  Direct: "Direct",
  "Paid Search": "Căutare plătită",
  "Cross-network": "Pe mai multe rețele",
  "Paid Social": "Publicitate cu plată în rețele sociale",
  Email: "E-mail",
  Referral: "Recomandare",
  "Organic Social": "Rețele sociale organice",
  "Paid Shopping": "Cumpărături cu plată",
  "AI Assistant": "Asistent AI",
};

/** Shorter names for chart axes, where the full GA4 name does not fit. */
export const CHANNEL_SHORT_RO: Record<Channel, string> = {
  ...CHANNEL_RO,
  "Paid Social": "Social plătit",
  "Organic Social": "Social organic",
  "Cross-network": "Pe mai multe rețele",
};

export const PAID_CHANNELS: ReadonlySet<Channel> = new Set<Channel>(["Paid Search", "Cross-network", "Paid Social", "Paid Shopping"]);

export const DEVICE_RO: Record<Device, string> = { mobile: "mobil", desktop: "desktop", tablet: "tabletă" };
/** "pe mobil", "pe desktop", "pe tabletă" */
export const DEVICE_ON: Record<Device, string> = { mobile: "pe mobil", desktop: "pe desktop", tablet: "pe tabletă" };

/** Metric names: GA4 terms where GA4 has one. */
export const METRIC_RO = {
  sessions: "Sesiuni",
  "engaged-sessions": "Sesiuni cu interacțiune",
  "engagement-rate": "Rata de interacțiune",
  "key-events": "Evenimente cheie (achiziții)",
  cr: "Rata de conversie",
  revenue: "Venit total",
  aov: "Valoarea medie a comenzii (AOV)",
  "ad-cost": "Costul anunțurilor",
  roas: "ROAS",
  cpa: "Cost per achiziție (CPA)",
  rps: "Venit pe sesiune",
} as const;

export type MetricKey = keyof typeof METRIC_RO;

/** The site-wide KPIs carry GA4's own term too, once, where the plain name differs from it. */
export const KPI_NAME_RO: Partial<Record<MetricKey, string>> = {
  cr: "Rata de conversie (rata de evenimente cheie din sesiune)",
  aov: "Valoarea medie a comenzii (venitul mediu generat de achiziții)",
  roas: "ROAS (rentabilitatea cheltuielilor publicitare)",
};

/** Short names for KPI tiles and chart titles. */
export const METRIC_SHORT_RO: Record<MetricKey, string> = {
  sessions: "Sesiuni",
  "engaged-sessions": "Sesiuni cu interacțiune",
  "engagement-rate": "Rata de interacțiune",
  "key-events": "Achiziții",
  cr: "Rata de conversie",
  revenue: "Venit total",
  aov: "Valoarea medie a comenzii",
  "ad-cost": "Costul anunțurilor",
  roas: "ROAS",
  cpa: "Cost per achiziție",
  rps: "Venit pe sesiune",
};
