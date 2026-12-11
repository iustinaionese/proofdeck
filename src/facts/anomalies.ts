// Anomaly detection on daily series, in code, before any model sees the data.
//
// Conversion-rate drops: binary segmentation of the daily key events with a Poisson
// likelihood. A split is kept when it is strong (likelihood-ratio statistic above 16)
// and large (at least 12% between the two sides). A split counts as a drop when the
// rate after it, up to the end of the month, is at least 20% below the segment just
// before it and 15% below the previous month; a segment that was itself a promo high
// (25% above the previous month) is not a baseline, so the end of Black Friday week is
// never reported as a drop. Days with no key events at all are tracking gaps and are
// left out of the search.

export interface DayCounts {
  date: string;
  sessions: number;
  keyEvents: number;
  revenue: number;
}

export interface CrDrop {
  /** First day at the lower rate. */
  from: string;
  to: string;
  /** The segment the drop is measured against. */
  beforeFrom: string;
  beforeTo: string;
  /** Rates in percent. */
  before: number;
  after: number;
  sessionsAfter: number;
  daysAfter: number;
  /** 2 x log-likelihood gain of the split. */
  strength: number;
}

const MIN_SEGMENT = 3;
const MIN_STRENGTH = 16;
const MIN_SPLIT_CHANGE = 0.12;
const MIN_DROP = 0.2;
const BELOW_PREVIOUS = 0.85;
const PROMO_HIGH = 1.25;
const MIN_DAYS_AFTER = 5;

const loglik = (events: number, sessions: number) => (events > 0 && sessions > 0 ? events * Math.log(events / sessions) - events : 0);

function splits(days: readonly DayCounts[]): { at: number; strength: number }[] {
  const pre = [{ s: 0, e: 0 }];
  for (const d of days) pre.push({ s: pre[pre.length - 1]!.s + d.sessions, e: pre[pre.length - 1]!.e + d.keyEvents });
  const sum = (lo: number, hi: number) => ({ s: pre[hi]!.s - pre[lo]!.s, e: pre[hi]!.e - pre[lo]!.e });
  const out: { at: number; strength: number }[] = [];
  const walk = (lo: number, hi: number) => {
    if (hi - lo < 2 * MIN_SEGMENT) return;
    const all = sum(lo, hi);
    const base = loglik(all.e, all.s);
    let best: { at: number; gain: number; change: number } | null = null;
    for (let k = lo + MIN_SEGMENT; k <= hi - MIN_SEGMENT; k++) {
      const l = sum(lo, k);
      const r = sum(k, hi);
      if (l.s === 0 || r.s === 0) continue;
      const gain = loglik(l.e, l.s) + loglik(r.e, r.s) - base;
      if (!best || gain > best.gain) best = { at: k, gain, change: l.e === 0 ? 1 : Math.abs(r.e / r.s / (l.e / l.s) - 1) };
    }
    if (!best || 2 * best.gain < MIN_STRENGTH || best.change < MIN_SPLIT_CHANGE) return;
    out.push({ at: best.at, strength: 2 * best.gain });
    walk(lo, best.at);
    walk(best.at, hi);
  };
  walk(0, days.length);
  return out.sort((a, b) => a.at - b.at);
}

/**
 * The conversion-rate drop of one device in the current month, if there is one.
 * `previousRate` is the device's rate in the previous month, in percent.
 */
export function findCrDrop(current: readonly DayCounts[], previousRate: number, gapDays: ReadonlySet<string>): CrDrop | null {
  const days = current.filter((d) => !gapDays.has(d.date));
  const cuts = splits(days);
  const rate = (lo: number, hi: number) => {
    let s = 0;
    let e = 0;
    for (let i = lo; i < hi; i++) {
      s += days[i]!.sessions;
      e += days[i]!.keyEvents;
    }
    return { rate: s > 0 ? (e / s) * 100 : 0, sessions: s };
  };
  let best: (CrDrop & { lost: number }) | null = null;
  for (let i = 0; i < cuts.length; i++) {
    const at = cuts[i]!.at;
    const start = i === 0 ? 0 : cuts[i - 1]!.at;
    if (days.length - at < MIN_DAYS_AFTER) continue;
    const before = rate(start, at);
    const after = rate(at, days.length);
    const isDrop = after.rate <= before.rate * (1 - MIN_DROP) && after.rate <= previousRate * BELOW_PREVIOUS && before.rate <= previousRate * PROMO_HIGH;
    if (!isDrop) continue;
    const lost = after.sessions * (before.rate - after.rate);
    if (!best || lost > best.lost) {
      best = {
        from: days[at]!.date,
        to: days[days.length - 1]!.date,
        beforeFrom: days[start]!.date,
        beforeTo: days[at - 1]!.date,
        before: before.rate,
        after: after.rate,
        sessionsAfter: after.sessions,
        daysAfter: days.length - at,
        strength: cuts[i]!.strength,
        lost,
      };
    }
  }
  if (!best) return null;
  const { lost: _lost, ...drop } = best;
  return drop;
}

/** Days with sessions but not a single key event: the tag stopped firing. */
export function zeroKeyEventDays(current: readonly DayCounts[]): string[] {
  return current.filter((d) => d.sessions > 0 && d.keyEvents === 0).map((d) => d.date);
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export interface Spikes {
  days: string[];
  peak: string;
  peakRevenue: number;
  medianRevenue: number;
}

/** Days whose revenue is far above the month's median: above 1,6x and 6 robust deviations. */
export function revenueSpikes(current: readonly DayCounts[]): Spikes | null {
  const values = current.map((d) => d.revenue);
  if (values.length < 7) return null;
  const m = median(values);
  const mad = median(values.map((v) => Math.abs(v - m)));
  const limit = Math.max(m * 1.6, m + 6 * 1.4826 * mad);
  const days = current.filter((d) => d.revenue > limit);
  if (days.length === 0 || m <= 0) return null;
  const peak = days.reduce((a, b) => (b.revenue > a.revenue ? b : a));
  return { days: days.map((d) => d.date), peak: peak.date, peakRevenue: peak.revenue, medianRevenue: m };
}
