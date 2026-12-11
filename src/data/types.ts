// The shape of a client's export, as the pipeline reads it from data/.
// Column names follow the GA4 Data API (sessionDefaultChannelGroup, deviceCategory...),
// values are English as the API returns them; Romanian labels come later, in the facts.

export type Device = "mobile" | "desktop" | "tablet";
export const DEVICES: readonly Device[] = ["mobile", "desktop", "tablet"];

export type Platform = "google_ads" | "meta_ads";

/** GA4 default channel groups used in the synthetic shops. */
export type Channel =
  | "Organic Search"
  | "Direct"
  | "Paid Search"
  | "Cross-network"
  | "Paid Social"
  | "Email"
  | "Referral"
  | "Organic Social"
  | "Paid Shopping"
  | "AI Assistant";

/** What GA4 shows as the session campaign for traffic that has none. */
export const NO_CAMPAIGN = "(not set)";

/** One row of the GA4 export: day x channel x device, and campaign for paid traffic. */
export interface Ga4Row {
  date: string;
  channel: Channel;
  device: Device;
  campaign: string;
  sessions: number;
  engagedSessions: number;
  keyEvents: number;
  revenue: number;
}

/** One row of the ad-spend export: campaign x day. */
export interface AdRow {
  date: string;
  platform: Platform;
  campaign: string;
  cost: number;
  clicks: number;
  impressions: number;
}

/** A date range the agency knows about, from the client's promo calendar. */
export interface PromoWindow {
  id: string; // "bf-week"
  label: string; // "săptămâna Black Friday"
  from: string;
  to: string;
}

/** The agency's sheet for a client: what is known besides the exports. */
export interface ClientSheet {
  id: string; // "demo-living", "s01"
  name: string; // "Demo Living"
  pseudonym: string; // "Clientul A"
  /** Other spellings of the brand that may appear in campaign names or texts. */
  brandVariants: string[];
  industry: string;
  audience: string;
  goal: string;
  current: { from: string; to: string };
  previous: { from: string; to: string };
  windows: PromoWindow[];
  seed: number;
}

export interface ClientData {
  sheet: ClientSheet;
  ga4: Ga4Row[];
  ads: AdRow[];
}

/** One planted finding of an eval scenario, with the fact ids that prove it. */
export interface AnswerKeyFinding {
  id: string; // "P1"
  kind: FindingKind;
  label: string; // Romanian
  factIds: string[];
}

export type FindingKind =
  | "device_cr_drop"
  | "channel_traffic_drop"
  | "channel_traffic_rise"
  | "campaign_roas_up"
  | "campaign_roas_down"
  | "aov_shift"
  | "spend_up_no_revenue"
  | "tracking_gap"
  | "new_campaign";
