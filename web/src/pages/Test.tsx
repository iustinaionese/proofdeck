// Test: the eval scorecard (design.md, section 3). Position identifies the model, so both
// bars are teal; the better value is bold and marked "mai bun".

import type { EvalModelSummary } from "../../../src/shared/contract";
import { PageHead, PanelHead } from "../components/Heads";
import { InfoButton } from "../components/Info";
import { countNoun, formatRo, seconds, usd } from "../lib/format";
import { useApp } from "../state";

interface Metric {
  label: string;
  note: string;
  value: (m: EvalModelSummary) => number;
  show: (m: EvalModelSummary) => string;
  /** Which direction is better; null when no side can be better (a hard requirement). */
  better: "higher" | "lower" | null;
  /** Bar length as a share of this. */
  scale: (a: EvalModelSummary, b: EvalModelSummary) => number;
}

const METRICS: Metric[] = [
  {
    label: "Constatări găsite",
    note: "dintre cele plantate în date",
    value: (m) => m.plantedFound,
    show: (m) => `${formatRo(m.plantedFound)} / ${formatRo(m.plantedTotal)}`,
    better: "higher",
    scale: (a) => a.plantedTotal,
  },
  {
    label: "Afirmații blocate",
    note: "oprite de verificări înainte de om",
    value: (m) => m.blocked,
    show: (m) => `${formatRo(m.blocked)} din ${formatRo(m.claims)}`,
    better: "lower",
    scale: (a, b) => Math.max(a.blocked, b.blocked, 1),
  },
  {
    label: "Cifre inventate ajunse la „verificat”",
    note: "cerința: 0",
    value: (m) => m.inventedNumbersPassed,
    show: (m) => formatRo(m.inventedNumbersPassed),
    better: null,
    scale: (a, b) => Math.max(a.inventedNumbersPassed, b.inventedNumbersPassed, 1),
  },
  {
    label: "Cost pe raport",
    note: "prin OpenRouter",
    value: (m) => m.costPerReportUsd,
    show: (m) => usd(m.costPerReportUsd),
    better: "lower",
    scale: (a, b) => Math.max(a.costPerReportUsd, b.costPerReportUsd),
  },
  {
    label: "Latență, mediana",
    note: "un raport, un apel",
    value: (m) => m.p50LatencyMs,
    show: (m) => seconds(m.p50LatencyMs),
    better: "lower",
    scale: (a, b) => Math.max(a.p50LatencyMs, b.p50LatencyMs),
  },
];

function betterSide(metric: Metric, a: EvalModelSummary, b: EvalModelSummary): 0 | 1 | null {
  if (!metric.better) return null;
  const va = metric.value(a);
  const vb = metric.value(b);
  if (va === vb) return null;
  return metric.better === "higher" ? (va > vb ? 0 : 1) : va < vb ? 0 : 1;
}

function diff(metric: Metric, a: EvalModelSummary, b: EvalModelSummary): string {
  const va = metric.value(a);
  const vb = metric.value(b);
  if (va === vb) return "egal";
  if (metric.label.startsWith("Cost")) return `${formatRo(Math.abs(va - vb) / Math.min(va, vb) * 100, 0)}% diferență`;
  if (metric.label.startsWith("Latență")) return seconds(Math.abs(va - vb));
  return formatRo(Math.abs(va - vb));
}

export function Test() {
  const { evalData, run } = useApp();
  const [a, b] = evalData.models;
  const providerOf = (model: string) => run.runs.find((r) => r.model === model)?.provider ?? "";
  if (!a || !b) {
    return (
      <div className="page">
        <p className="empty">Evaluarea nu are două modele de comparat.</p>
      </div>
    );
  }
  const complete = (model: string) => evalData.cases.filter((c) => c.results.find((r) => r.model === model)?.missed.length === 0).length;
  const models = [a, b];
  return (
    <div className="page">
      <div className="grid12">
        <PageHead id="test.page" className="span12" title={<>Testul: {countNoun(evalData.scenarios, "client sintetic", "clienți sintetici")}, două modele</>} />

        {models.map((m) => (
          <section key={m.model} className="span6 panel">
            <h2>
              {m.label} · {providerOf(m.model) || m.model}
            </h2>
            <div className="panel-body">
              <div className="headline">
                {formatRo(complete(m.model))}/{formatRo(evalData.cases.length)}
              </div>
              <div className="hd-row" style={{ color: "var(--ink2)" }}>
                rapoarte cu toate constatările găsite
                <InfoButton id="test.model" />
              </div>
              <div className="muted" style={{ fontSize: 14, marginTop: 6 }}>
                {countNoun(m.claims, "afirmație scrisă", "afirmații scrise")} · {formatRo(m.verified)} verificate, {formatRo(m.toCheck)} de verificat, {formatRo(m.blocked)} blocate · cost total {usd(m.costUsd)}
              </div>
            </div>
          </section>
        ))}

        <section className="span12 panel" aria-labelledby="metrics-h">
          <PanelHead id="test.metrics" headingId="metrics-h">
            Comparația pe măsuri
          </PanelHead>
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: "24%" }}>Măsura</th>
                <th>{a.label}</th>
                <th>{b.label}</th>
                <th className="r" style={{ width: "14%" }}>
                  Diferența
                </th>
              </tr>
            </thead>
            <tbody>
              {METRICS.map((metric) => {
                const side = betterSide(metric, a, b);
                const scale = metric.scale(a, b) || 1;
                return (
                  <tr key={metric.label}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{metric.label}</div>
                      <div className="muted" style={{ fontSize: 12, lineHeight: "16px" }}>
                        {metric.note}
                      </div>
                    </td>
                    {models.map((m, i) => (
                      <td key={m.model}>
                        <div className="bar-cell">
                          <span className={`num${side === i ? " better" : ""}`} style={{ fontWeight: side === i ? 700 : 600 }}>
                            {metric.show(m)}
                            {side === i && <span className="better-tag">mai bun</span>}
                          </span>
                          <span className="bar" aria-hidden>
                            <i style={{ width: `${Math.min(100, (metric.value(m) / scale) * 100)}%` }} />
                          </span>
                        </div>
                      </td>
                    ))}
                    <td className="r num">{diff(metric, a, b)}</td>
                  </tr>
                );
              })}
              <tr>
                <td>
                  <div style={{ fontWeight: 600 }}>Testul de mutație</div>
                  <div className="muted" style={{ fontSize: 12, lineHeight: "16px" }}>
                    o cifră schimbată în fiecare afirmație verificată, ambele modele
                  </div>
                </td>
                <td colSpan={2}>
                  <div className="bar-cell" style={{ gridTemplateColumns: "1fr 240px" }}>
                    <span className="num">
                      {formatRo(evalData.mutationTest.caught)} din {formatRo(evalData.mutationTest.altered)} cifre schimbate, prinse de V2
                    </span>
                    <span className="bar" aria-hidden>
                      <i style={{ width: `${evalData.mutationTest.altered ? (evalData.mutationTest.caught / evalData.mutationTest.altered) * 100 : 0}%` }} />
                    </span>
                  </div>
                </td>
                <td className="r num">{evalData.mutationTest.caught === evalData.mutationTest.altered ? "toate prinse" : `${formatRo(evalData.mutationTest.altered - evalData.mutationTest.caught)} scăpate`}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="span12 panel" aria-labelledby="cases-h">
          <PanelHead id="test.cases" headingId="cases-h">
            Cele {formatRo(evalData.cases.length)} cazuri: constatări plantate găsite
          </PanelHead>
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 64 }}>Caz</th>
                <th>Client</th>
                <th>Constatări plantate</th>
                {models.map((m) => (
                  <th key={m.model} className="r" style={{ width: "13%" }}>
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {evalData.cases.map((c) => (
                <tr key={c.scenarioId}>
                  <td className="mono">{c.scenarioId}</td>
                  <td>
                    <div>{c.client}</div>
                    <div className="muted" style={{ fontSize: 12, lineHeight: "16px" }}>
                      {c.industry}
                    </div>
                  </td>
                  <td>
                    {c.planted.map((p) => (
                      <div key={p.id} style={{ fontSize: 13, lineHeight: "18px" }}>
                        <span className="code" style={{ color: "var(--ink3)" }}>
                          {p.id}
                        </span>{" "}
                        {p.label}
                      </div>
                    ))}
                  </td>
                  {models.map((m) => {
                    const r = c.results.find((x) => x.model === m.model);
                    if (!r) return <td key={m.model} className="r muted">fără rezultat</td>;
                    const all = r.missed.length === 0;
                    return (
                      <td key={m.model} className="r">
                        <span className="num" style={{ fontWeight: all ? 700 : 600 }}>
                          {formatRo(r.found.length)} / {formatRo(c.planted.length)}
                        </span>
                        {r.missed.length > 0 && (
                          <div className="muted" style={{ fontSize: 12, lineHeight: "16px" }}>
                            lipsă: {r.missed.join(", ")}
                          </div>
                        )}
                        {(r.blocked > 0 || r.toCheck > 0) && (
                          <div className="muted" style={{ fontSize: 12, lineHeight: "16px" }}>
                            {r.blocked > 0 ? `${formatRo(r.blocked)} blocate` : ""}
                            {r.blocked > 0 && r.toCheck > 0 ? ", " : ""}
                            {r.toCheck > 0 ? `${formatRo(r.toCheck)} de verificat` : ""}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
