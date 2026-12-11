# Fact ids

Every number the model may use is a fact with a stable, readable id. The engine is `src/facts/engine.ts`; this file is the list. Ids never contain a real name: campaigns get a code (`g1`, `m2`), channels and devices an English slug.

## Conventions

- **Suffix = period.** `.cur` is the report month (`period: "current"`), `.prev` the month before (`"previous"`), `.delta` the change (`"change"`). Facts about a date range inside the month (anomalies, promo windows) have `period: "window"`.
- **`.delta` is a change in percent** (`unit: "percent"`, display "+12,4%"), except for rates.
- **Rates** (conversion rate, engagement rate) have `.delta` in percentage points (`unit: "pp"`, "−0,43 pp") and `.delta-rel` as the relative change in percent.
- **Values are in display units:** percent 1.62 is "1,62%", pp 0.43 is "0,43 puncte procentuale", ratio 3.4 is "3,4x". Displays are ro-RO, with "−" (U+2212) for negatives and an explicit "+" on positive changes.
- **A fact exists only when it is defined:** no ROAS without cost, no `.prev` or `.delta` for something that did not exist the month before, no anomaly fact when nothing was detected.
- **Provenance:** `formula` repeats the operands ("8 / 320 × 100"), `source` names the file, the row count and the filter, and the optional `sample` holds up to 5 of those rows per file, with the columns the formula reads in `used`.
- Codes and slugs:
  - `<channel>`: `organic-search`, `direct`, `paid-search`, `cross-network`, `paid-social`, `email`, `referral`, `organic-social`, `paid-shopping`, `ai-assistant` (GA4 default channel groups; labels use GA4's Romanian names).
  - `<device>`: `mobile`, `desktop`, `tablet`.
  - `<code>`: `g1`, `g2`... for Google Ads, `m1`, `m2`... for Meta Ads; brand-like campaigns first, then by name (`src/data/campaigns.ts`). Brand-like campaigns appear to the model as "Campania G1" and so on.
  - `<id>`: a promo window from the client's calendar, e.g. `bf-week`.

## KPIs (group `kpi`)

| Id | Unit | What |
|---|---|---|
| `kpi.sessions.{cur,prev,delta}` | count | Sessions |
| `kpi.engaged-sessions.{cur,prev,delta}` | count | Engaged sessions |
| `kpi.engagement-rate.{cur,prev}` | percent | Engaged sessions / sessions × 100 |
| `kpi.engagement-rate.delta`, `.delta-rel` | pp, percent | Its change |
| `kpi.key-events.{cur,prev,delta}` | count | Key events (purchases) |
| `kpi.cr.{cur,prev}` | percent | Session key event rate: key events / sessions × 100 |
| `kpi.cr.delta`, `.delta-rel` | pp, percent | Its change |
| `kpi.revenue.{cur,prev,delta}` | ron | Total revenue |
| `kpi.aov.{cur,prev,delta}` | ron | Revenue / key events |
| `kpi.ad-cost.{cur,prev,delta}` | ron | Google Ads + Meta Ads cost |
| `kpi.roas.{cur,prev,delta}` | ratio | GA4 revenue of campaign rows / ad cost |
| `kpi.cpa.{cur,prev,delta}` | ron | Ad cost / key events of campaign rows |
| `kpi.roas.breakeven` | ratio | 1x: a definition, not a measurement, so "sub 1x" can be cited |

## Segments

| Id | Unit | What |
|---|---|---|
| `channel.<channel>.sessions.{cur,delta}` | count, percent | Sessions of the channel |
| `channel.<channel>.cr.cur` | percent | Its conversion rate |
| `channel.<channel>.revenue.{cur,delta}` | ron, percent | Its revenue |
| `channel.<channel>.revenue-share.cur` | percent | Share of the month's revenue |
| `channel.<channel>.rps.cur` | ron | Revenue per session |
| `channel.<channel>.ad-cost.cur` | ron | Paid channels only: cost of their campaigns |
| `channel.<channel>.roas.{cur,prev,delta}` | ratio, percent | Paid channels only |
| `device.<device>.sessions.{cur,delta}` | count, percent | Sessions on the device |
| `device.<device>.sessions-share.cur` | percent | Share of the month's sessions |
| `device.<device>.cr.{cur,prev}` | percent | Conversion rate on the device |
| `device.<device>.cr.delta`, `.delta-rel` | pp, percent | Its change |
| `device.<device>.revenue.{cur,delta}` | ron, percent | Revenue on the device |
| `device.<device>.aov.cur` | ron | Its average order value |
| `campaign.<code>.ad-cost.{cur,delta}` | ron, percent | Cost of the campaign |
| `campaign.<code>.revenue.{cur,delta}` | ron, percent | Its GA4 revenue |
| `campaign.<code>.roas.{cur,prev,delta}` | ratio, percent | Its ROAS |
| `campaign.<code>.cpa.cur` | ron | Its cost per purchase |

## Anomalies (group `anomaly`, period `window`)

| Id | Unit | What |
|---|---|---|
| `anomaly.<device>-cr-drop` | percent | Relative drop of the device's conversion rate from the change point to the month's end, against the segment before it |
| `anomaly.<device>-cr-drop.pp` | pp | The same drop in points |
| `anomaly.<device>-cr-drop.before`, `.after` | percent | The two rates; the labels carry the dates |
| `anomaly.<device>-cr-drop.days` | days | Days since the change point |
| `anomaly.<device>-cr-drop.sessions-after` | count | Sessions on the device since then |
| `anomaly.<device>-cr-drop.revenue-at-risk` | ron | Sessions after × (rate before − rate after) × the device's AOV |
| `anomaly.zero-key-events` | days | Days with sessions but no key event (a tracking gap) |
| `anomaly.zero-key-events.sessions` | count | Sessions on those days |
| `anomaly.zero-key-events.revenue-gap` | ron | Estimated unrecorded revenue: those sessions × the rest of the month's CR × AOV |
| `anomaly.revenue-spike.days` | days | Days with revenue above 1,6 × the daily median and above median + 6 MAD |
| `anomaly.revenue-spike.peak` | ron | Revenue on the peak day (the label has the date) |
| `anomaly.revenue-spike.ratio` | ratio | Peak day / daily median |
| `anomaly.new-campaign.<code>` | days | A campaign with cost this month and none the month before: days with cost |

The conversion-rate change point comes from binary segmentation of daily key events with a Poisson likelihood (`src/facts/anomalies.ts`): a split needs a likelihood-ratio statistic of 16 and a 12% difference; a drop must be 20% below the segment before it and 15% below the previous month, and that segment must not be a promo high. Tracking-gap days are left out of the search.

## Decomposition (group `decomposition`, period `change`)

| Id | Unit | What |
|---|---|---|
| `decomp.revenue-change` | ron | Revenue this month minus last month |
| `decomp.sessions-effect`, `decomp.cr-effect`, `decomp.aov-effect` | ron | LMDI effects: revenue = sessions × CR × AOV; effect of x = L(R1, R0) × ln(x1 / x0), L the logarithmic mean. The three add up exactly to the change |

## Promo windows (group `kpi`, period `window`)

For each window of the client's calendar inside the report month (Demo Living: `bf-week`, 2–8 November):

| Id | Unit | What |
|---|---|---|
| `window.<id>.revenue`, `.sessions`, `.cr`, `.aov`, `.rps` | ron, count, percent, ron, ron | The window's totals |
| `window.<id>.revenue-share` | percent | Its share of the month's revenue |
| `window.<id>.lift` | ratio | Its average daily revenue / the previous month's average daily revenue |
| `window.<id>.rps.<channel>` | ron | Revenue per session by channel in the window (group `channel`); the top one says so in its label |

## Series

`daily.revenue`, `daily.sessions`, `device.cr.daily.<device>` (daily; `compare` is the previous month aligned by day of the month), `channel.sessions`, `channel.revenue`, `campaign.roas`, `campaign.ad-cost`, `channel.rps.<id>`, `decomp.revenue` (categorical). Revenue and cost points are whole RON; rates keep two decimals. A fact's `seriesId` names the chart that shows it.
