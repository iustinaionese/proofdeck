// "Traseul cifrei": the vertical route of one number, from the figure to the computation
// to the export rows behind it (design.md, section 3).

import type { Fact, SourceSample } from "../../../src/shared/contract";
import { cellValue, countNoun } from "../lib/format";
import { definitionsIn } from "../../../src/shared/definitions";
import { RouteStation } from "./Glyphs";
import { InfoButton } from "./Info";
import { InfoTip } from "./InfoTip";

const COLUMN_LABEL: Record<string, string> = {
  date: "Data",
  sessionDefaultChannelGroup: "Canal",
  deviceCategory: "Disp.",
  sessionCampaignName: "Campanie",
  sessions: "Ses.",
  engagedSessions: "Ses. impl.",
  keyEvents: "Ev. cheie",
  totalRevenue: "Venit",
  platform: "Platformă",
  campaign: "Campanie",
  cost: "Cost",
  clicks: "Clicuri",
  impressions: "Afișări",
};

/** Date, the dimensions that vary across the sample rows, then the columns the formula reads. */
function visibleColumns(s: SourceSample): number[] {
  const idx = (name: string) => s.columns.indexOf(name);
  const out: number[] = [];
  s.columns.forEach((name, i) => {
    if (s.used.includes(name)) return;
    const values = s.rows.map((r) => r[i]);
    const isText = values.every((v) => typeof v === "string");
    if (!isText) return;
    if (name === "date" || new Set(values).size > 1) out.push(i);
  });
  const dims = out.slice(0, 2);
  const used = s.used.map(idx).filter((i) => i >= 0);
  return [...dims, ...used];
}

function SampleTable({ s }: { s: SourceSample }) {
  const cols = visibleColumns(s);
  return (
    <div style={{ marginTop: 6 }}>
      <table className="src-table">
        <thead>
          <tr>
            {cols.map((c) => {
              const name = s.columns[c] ?? "";
              const numeric = s.rows.some((r) => typeof r[c] === "number");
              return (
                <th key={c} className={numeric ? "r" : undefined} title={name}>
                  {COLUMN_LABEL[name] ?? name}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {s.rows.map((row, ri) => (
            <tr key={ri}>
              {cols.map((c) => {
                const v = row[c];
                const name = s.columns[c] ?? "";
                const used = s.used.includes(name);
                return (
                  <td key={c} className={[typeof v === "number" ? "r" : "", used ? "used" : ""].join(" ").trim() || undefined}>
                    {v === undefined ? "" : cellValue(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="code" style={{ fontSize: 12, lineHeight: "18px", color: "var(--ink3)", marginTop: 6 }}>
        … {countNoun(s.total, "rând", "rânduri")} în total · {s.file}
      </div>
    </div>
  );
}

export function NumberRoute({ fact, raw }: { fact: Fact | null; raw: string | null }) {
  if (!fact) {
    return (
      <div className="route">
        <div className="rstation">
          <RouteStation bad />
          <div>
            <div className="label">Cifra</div>
            <div className="big" style={{ color: "var(--bad-text)" }}>
              {raw ?? "?"}
            </div>
            <div style={{ fontSize: 14, lineHeight: "20px", color: "var(--bad-text)" }}>Nu are traseu: niciun fapt citat nu calculează această cifră. V2 o blochează.</div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="route">
      <div className="rstation">
        <div className="rline" />
        <RouteStation verified />
        <div>
          <div className="label">Cifra</div>
          <div className="big">{fact.display}</div>
          <div style={{ fontSize: 14, lineHeight: "20px" }}>
            {fact.label}
            {definitionsIn(fact.label)
              .slice(0, 2)
              .map((d) => (
                <InfoTip key={d.term} title={d.term} text={d.text} align="right" />
              ))}
          </div>
          <div className="code" style={{ fontSize: 12, lineHeight: "18px", color: "var(--ink3)", marginTop: 2 }}>
            {fact.id}
          </div>
        </div>
      </div>
      <div className="rstation">
        <div className="rline" />
        <RouteStation />
        <div>
          <div className="label">Calcul</div>
          <div className="code" style={{ fontSize: 14, lineHeight: "20px", marginTop: 2 }}>
            {fact.formula}
          </div>
        </div>
      </div>
      <div className="rstation">
        <RouteStation />
        <div style={{ minWidth: 0 }}>
          <div className="hd-row">
            <div className="label">Rânduri sursă</div>
            <InfoButton id="verificare.rows" />
          </div>
          <div style={{ fontSize: 13, lineHeight: "19px", color: "var(--ink2)", marginTop: 2 }}>{fact.source}</div>
          {fact.sample && fact.sample.length > 0 ? (
            fact.sample.map((s) => <SampleTable key={s.file} s={s} />)
          ) : (
            <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
              {countNoun(fact.rows, "rând", "rânduri")} în spatele cifrei; exportul nu are rânduri de probă pentru acest fapt.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
