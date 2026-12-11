// A client's folder under data/: the agency's sheet (client.json), the GA4 export
// (ga4.csv), the ad-spend export (ads.csv) and, for eval clients, the answer key.
// The pipeline reads these files, never the generator's memory, as it would with a
// real client's exports.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHANNEL_SLUG } from "../facts/labels.js";
import { DEVICES, type AdRow, type AnswerKeyFinding, type Channel, type ClientData, type ClientSheet, type Device, type Ga4Row, type Platform } from "./types.js";

const GA4_COLUMNS = ["date", "sessionDefaultChannelGroup", "deviceCategory", "sessionCampaignName", "sessions", "engagedSessions", "keyEvents", "totalRevenue"] as const;
const ADS_COLUMNS = ["date", "platform", "campaign", "cost", "clicks", "impressions"] as const;

function csvField(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(columns: readonly string[], rows: (string | number)[][]): string {
  return [columns.join(","), ...rows.map((r) => r.map(csvField).join(","))].join("\n") + "\n";
}

/** RFC 4180 reading: quoted fields may hold commas, quotes and line breaks; CRLF is accepted. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1 || r[0] !== "");
}

function readTable(path: string, columns: readonly string[]): Record<string, string>[] {
  const [header, ...rows] = parseCsv(readFileSync(path, "utf8"));
  if (!header || columns.some((c, i) => header[i] !== c)) {
    throw new Error(`${path}: expected the columns ${columns.join(", ")}, found ${(header ?? []).join(", ")}`);
  }
  return rows.map((r, n) => {
    if (r.length !== columns.length) throw new Error(`${path}, row ${n + 2}: ${r.length} fields instead of ${columns.length}`);
    return Object.fromEntries(columns.map((c, i) => [c, r[i]!]));
  });
}

const num = (v: string, where: string) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${where}: "${v}" is not a number`);
  return n;
};

const CHANNELS = new Set(Object.keys(CHANNEL_SLUG));

export function writeClient(dir: string, data: ClientData, answerKey?: AnswerKeyFinding[]): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "client.json"), `${JSON.stringify(data.sheet, null, 2)}\n`);
  writeFileSync(
    join(dir, "ga4.csv"),
    toCsv(
      GA4_COLUMNS,
      data.ga4.map((r) => [r.date, r.channel, r.device, r.campaign, r.sessions, r.engagedSessions, r.keyEvents, r.revenue.toFixed(2)]),
    ),
  );
  writeFileSync(
    join(dir, "ads.csv"),
    toCsv(
      ADS_COLUMNS,
      data.ads.map((r) => [r.date, r.platform, r.campaign, r.cost.toFixed(2), r.clicks, r.impressions]),
    ),
  );
  if (answerKey) writeFileSync(join(dir, "answer-key.json"), `${JSON.stringify(answerKey, null, 2)}\n`);
}

export function readClient(dir: string): ClientData {
  const sheetPath = join(dir, "client.json");
  if (!existsSync(sheetPath)) throw new Error(`${dir} has no client.json: run npm run generate first`);
  const sheet = JSON.parse(readFileSync(sheetPath, "utf8")) as ClientSheet;
  const ga4: Ga4Row[] = readTable(join(dir, "ga4.csv"), GA4_COLUMNS).map((r, i) => {
    const where = `ga4.csv row ${i + 2}`;
    if (!CHANNELS.has(r.sessionDefaultChannelGroup!)) throw new Error(`${where}: unknown channel group "${r.sessionDefaultChannelGroup}"`);
    if (!DEVICES.includes(r.deviceCategory as Device)) throw new Error(`${where}: unknown device "${r.deviceCategory}"`);
    return {
      date: r.date!,
      channel: r.sessionDefaultChannelGroup as Channel,
      device: r.deviceCategory as Device,
      campaign: r.sessionCampaignName!,
      sessions: num(r.sessions!, where),
      engagedSessions: num(r.engagedSessions!, where),
      keyEvents: num(r.keyEvents!, where),
      revenue: num(r.totalRevenue!, where),
    };
  });
  const ads: AdRow[] = readTable(join(dir, "ads.csv"), ADS_COLUMNS).map((r, i) => {
    const where = `ads.csv row ${i + 2}`;
    if (r.platform !== "google_ads" && r.platform !== "meta_ads") throw new Error(`${where}: unknown platform "${r.platform}"`);
    return {
      date: r.date!,
      platform: r.platform as Platform,
      campaign: r.campaign!,
      cost: num(r.cost!, where),
      clicks: num(r.clicks!, where),
      impressions: num(r.impressions!, where),
    };
  });
  return { sheet, ga4, ads };
}

export function readAnswerKey(dir: string): AnswerKeyFinding[] {
  return JSON.parse(readFileSync(join(dir, "answer-key.json"), "utf8")) as AnswerKeyFinding[];
}
