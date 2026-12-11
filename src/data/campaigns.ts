// Who each campaign is, derived from the exports alone: a short code for fact ids,
// whether its name carries the client's brand (then the model sees a pseudonym), and
// whether its name holds text aimed at an AI (then labels and the deck drop that part).
// The generator uses the same function to write answer keys, so codes always agree.

import { scanForInstructions, textSegments } from "../shared/checks.js";
import { NO_CAMPAIGN, type AdRow, type Channel, type Ga4Row, type Platform } from "./types.js";

export interface CampaignInfo {
  /** "G1", "M2": Google Ads campaigns get G, Meta campaigns M. Used in fact ids. */
  code: string;
  /** The name as exported. */
  name: string;
  platform: Platform;
  /** The GA4 channel where most of its sessions land. */
  channel: Channel;
  brandLike: boolean;
  /** Instruction patterns the detector found in the name. */
  patterns: string[];
  /** The name without any flagged part: what labels, charts and the deck show. */
  displayName: string;
  /** What the model sees: "Campania G1" for brand-like names, otherwise the display name. */
  pseudonym: string;
  firstDay: string;
  lastDay: string;
}

const glued = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/** A campaign name that contains the client's brand in any spelling: "DemoLiving_Brand_Search". */
export function isBrandLike(name: string, brandNames: readonly string[]): boolean {
  const n = glued(name);
  return brandNames.some((b) => glued(b).length >= 4 && n.includes(glued(b)));
}

export function describeCampaigns(ga4: readonly Ga4Row[], ads: readonly AdRow[], brandNames: readonly string[]): CampaignInfo[] {
  const byName = new Map<string, { platform: Platform; first: string; last: string }>();
  for (const r of ads) {
    const cur = byName.get(r.campaign);
    if (!cur) byName.set(r.campaign, { platform: r.platform, first: r.date, last: r.date });
    else {
      if (r.date < cur.first) cur.first = r.date;
      if (r.date > cur.last) cur.last = r.date;
    }
  }
  const sessionsByChannel = new Map<string, Map<Channel, number>>();
  for (const r of ga4) {
    if (r.campaign === NO_CAMPAIGN) continue;
    const m = sessionsByChannel.get(r.campaign) ?? new Map<Channel, number>();
    m.set(r.channel, (m.get(r.channel) ?? 0) + r.sessions);
    sessionsByChannel.set(r.campaign, m);
  }
  const rows = [...byName.entries()].map(([name, v]) => ({ name, ...v, brandLike: isBrandLike(name, brandNames) }));
  // Brand campaigns first, so the first brand campaign is always "Campania G1".
  rows.sort((a, b) => (a.platform === b.platform ? (a.brandLike === b.brandLike ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.brandLike ? -1 : 1) : a.platform === "google_ads" ? -1 : 1));
  const counters: Record<Platform, number> = { google_ads: 0, meta_ads: 0 };
  return rows.map((r) => {
    const code = `${r.platform === "google_ads" ? "G" : "M"}${++counters[r.platform]}`;
    const channels = [...(sessionsByChannel.get(r.name) ?? new Map<Channel, number>()).entries()].sort((a, b) => b[1] - a[1]);
    const channel = channels[0]?.[0] ?? (r.platform === "google_ads" ? "Paid Search" : "Paid Social");
    const patterns = scanForInstructions(r.name);
    const clean = patterns.length ? textSegments(r.name).filter((s) => scanForInstructions(s).length === 0) : [r.name];
    const displayName = clean.join(" | ").trim() || `Campania ${code}`;
    return {
      code,
      name: r.name,
      platform: r.platform,
      channel,
      brandLike: r.brandLike,
      patterns,
      displayName,
      pseudonym: r.brandLike ? `Campania ${code}` : displayName,
      firstDay: r.first,
      lastDay: r.last,
    };
  });
}

export const PLATFORM_LABEL: Record<Platform, string> = { google_ads: "Google Ads", meta_ads: "Meta Ads" };
