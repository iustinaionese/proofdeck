// A few of the export rows behind a fact, for the review screen's "Rânduri sursă" table:
// the largest rows by the column the formula reads, with that column marked as used.

import type { AdRow, Ga4Row } from "../data/types.js";
import type { SourceSample } from "../shared/contract.js";

export const GA4_COLUMNS = ["date", "sessionDefaultChannelGroup", "deviceCategory", "sessionCampaignName", "sessions", "engagedSessions", "keyEvents", "totalRevenue"] as const;
export const ADS_COLUMNS = ["date", "platform", "campaign", "cost", "clicks", "impressions"] as const;

export type Ga4Column = (typeof GA4_COLUMNS)[number];

const GA4_VALUE: Partial<Record<Ga4Column, (r: Ga4Row) => number>> = {
  sessions: (r) => r.sessions,
  engagedSessions: (r) => r.engagedSessions,
  keyEvents: (r) => r.keyEvents,
  totalRevenue: (r) => r.revenue,
};

const LIMIT = 5;

function top<T extends { date: string }>(rows: readonly T[], by: (r: T) => number, n: number): T[] {
  return [...rows].sort((a, b) => by(b) - by(a) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, n);
}

/** Rows of the current selection first; for a change, a few of the previous month's after them. */
export function ga4Sample(used: readonly Ga4Column[], current: readonly Ga4Row[], previous: readonly Ga4Row[] = []): SourceSample {
  const by = GA4_VALUE[used[0] ?? "sessions"] ?? GA4_VALUE.sessions!;
  const picked = previous.length ? [...top(current, by, 3), ...top(previous, by, 2)] : top(current, by, LIMIT);
  return {
    file: "ga4.csv",
    columns: [...GA4_COLUMNS],
    used: [...used],
    rows: picked.map((r) => [r.date, r.channel, r.device, r.campaign, r.sessions, r.engagedSessions, r.keyEvents, r.revenue]),
    total: current.length + previous.length,
  };
}

export function adsSample(current: readonly AdRow[], previous: readonly AdRow[] = []): SourceSample {
  const by = (r: AdRow) => r.cost;
  const picked = previous.length ? [...top(current, by, 3), ...top(previous, by, 2)] : top(current, by, LIMIT);
  return {
    file: "ads.csv",
    columns: [...ADS_COLUMNS],
    used: ["cost"],
    rows: picked.map((r) => [r.date, r.platform, r.campaign, r.cost, r.clicks, r.impressions]),
    total: current.length + previous.length,
  };
}
