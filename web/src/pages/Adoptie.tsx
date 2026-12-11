// Adopție: the three pilot KPIs from the local traces, an example week (clearly labelled),
// the 30-day pilot plan and the one-page workshop template for the group's companies (prints on A4).

import { Sparkline } from "../components/Glyphs";
import { PageHead, PanelHead } from "../components/Heads";
import { InfoButton } from "../components/Info";
import { clock, countNoun, dateTime, formatRo, minutes, percentOf } from "../lib/format";
import { useApp } from "../state";

const PRINCIPLE = "Codul calculează, AI-ul explică, verificările păzesc, omul aprobă.";

const EXAMPLE_WEEK = [
  { day: "Luni", who: "Consultant 1", client: "Clientul B", manual: 95, proof: 38, asIs: 81, edited: 3, rejected: 1 },
  { day: "Marți", who: "Consultant 2", client: "Clientul C", manual: 110, proof: 46, asIs: 74, edited: 5, rejected: 1 },
  { day: "Miercuri", who: "Consultant 1", client: "Clientul D", manual: 80, proof: 31, asIs: 86, edited: 2, rejected: 0 },
  { day: "Joi", who: "Consultant 3", client: "Clientul E", manual: 120, proof: 52, asIs: 69, edited: 6, rejected: 2 },
  { day: "Vineri", who: "Consultant 2", client: "Clientul F", manual: 90, proof: 35, asIs: 83, edited: 3, rejected: 0 },
];

const PILOT = [
  { week: "Săpt. 0", text: "Cronometrăm 3 rapoarte lunare făcute manual. Alegem 2–3 consultanți și 5 clienți." },
  { week: "Săpt. 1", text: "Primele rapoarte prin ProofDeck, în paralel cu metoda manuală. Comparăm cifrele una câte una." },
  { week: "Săpt. 2", text: "Rapoarte reale prin ProofDeck. Urmărim timpul și editările; ajustăm promptul după afirmațiile pe care oamenii le resping." },
  { week: "Săpt. 3", text: "Trecem la 10 clienți. Un training de 45 de minute și 15 minute de feedback pe săptămână." },
  {
    week: "Săpt. 4",
    text: "Decidem: continuăm, extindem sau oprim, după cele 3 KPI-uri, cu ținte stabilite dinainte: −50% minute față de metoda manuală, cel puțin 70% afirmații aprobate fără editare, 0 cifre fără sursă.",
  },
];

const SCORE_COLUMNS = ["Proces", "Cine", "Cât de des", "Ore pe lună", "Unde stau datele", "Ce iese", "Costul unei greșeli", "Cine aprobă azi", "Instrument azi*"];

function printTemplate() {
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

export function Adoptie() {
  const { traces } = useApp();
  const totalClaims = traces.reduce((s, t) => s + t.claims, 0);
  const asIs = traces.reduce((s, t) => s + t.approvedAsIs + t.confirmed, 0);
  const avgMinutes = traces.length ? traces.reduce((s, t) => s + t.minutes, 0) / traces.length : 0;
  const unsourced = traces.reduce((s, t) => s + t.unsourced, 0);
  const empty = "apare după primul raport aprobat";

  return (
    <div className="page">
      <div className="grid12 print-root">
        <PageHead id="adoptie.page" className="span12" title="Adopție: pilotul de 30 de zile" />

        <section className="span12" aria-label="KPI-urile pilotului">
          <div className="kpis">
            <div className="kpi">
              <div className="hd-row">
                <div className="label">Minute pe raport</div>
                <InfoButton id="adoptie.minutes" />
              </div>
              {traces.length ? (
                <>
                  <div className="value">{formatRo(avgMinutes, 1)}</div>
                  <div className="delta">ținta: −50% față de timpul manual, măsurat în săptămâna 0</div>
                  <div style={{ marginTop: 8 }}>
                    <Sparkline values={traces.map((t) => t.minutes)} min={0} />
                  </div>
                </>
              ) : (
                <div className="value empty">{empty}</div>
              )}
            </div>
            <div className="kpi">
              <div className="hd-row">
                <div className="label">Afirmații aprobate fără editare</div>
                <InfoButton id="adoptie.asis" />
              </div>
              {traces.length ? (
                <>
                  <div className="value">{percentOf(asIs, totalClaims)}</div>
                  <div className="delta">
                    {formatRo(asIs)} din {formatRo(totalClaims)} · ținta: cel puțin 70%
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <Sparkline values={traces.map((t) => (t.claims ? ((t.approvedAsIs + t.confirmed) / t.claims) * 100 : 0))} reference={70} min={0} max={100} />
                  </div>
                </>
              ) : (
                <div className="value empty">{empty}</div>
              )}
            </div>
            <div className="kpi">
              <div className="hd-row">
                <div className="label">Cifre fără sursă ajunse la client</div>
                <InfoButton id="adoptie.unsourced" />
              </div>
              {traces.length ? (
                <>
                  <div className="value">{formatRo(unsourced)}</div>
                  <div className="delta">ținta: 0, impusă de verificări: o afirmație blocată de V2 nu se poate aproba</div>
                  <div style={{ marginTop: 8 }}>
                    <Sparkline values={traces.map((t) => t.unsourced)} reference={0} min={0} max={1} />
                  </div>
                </>
              ) : (
                <div className="value empty">{empty}</div>
              )}
            </div>
          </div>
        </section>

        <section className="span12 panel" aria-labelledby="traces-h">
          <PanelHead id="adoptie.traces" headingId="traces-h">
            Urmele rapoartelor din acest browser
          </PanelHead>
          {traces.length === 0 ? (
            <p className="empty muted" style={{ fontSize: 15 }}>
              Încă nicio urmă: rezolvă toate afirmațiile unui model în Verificare și urma apare aici.
            </p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Raport</th>
                  <th>Început</th>
                  <th className="r">Minute</th>
                  <th className="r">Aprobate fără editare</th>
                  <th className="r">Confirmate</th>
                  <th className="r">Editate</th>
                  <th className="r">Respinse</th>
                  <th>Export</th>
                </tr>
              </thead>
              <tbody>
                {traces.map((t) => (
                  <tr key={t.id}>
                    <td>{t.label}</td>
                    <td className="num">
                      {dateTime(t.startedAt)} până la {clock(t.finishedAt)}
                    </td>
                    <td className="r num">{minutes(t.minutes)}</td>
                    <td className="r num">{formatRo(t.approvedAsIs)}</td>
                    <td className="r num">{formatRo(t.confirmed)}</td>
                    <td className="r num">{formatRo(t.edited)}</td>
                    <td className="r num">{formatRo(t.rejected)}</td>
                    <td>{t.exported ? "exportat" : "neexportat"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="span12 panel" aria-labelledby="week-h">
          <PanelHead id="adoptie.week" headingId="week-h" extra={<span className="example-tag">Exemplu, nu date reale</span>}>
            O săptămână de pilot
          </PanelHead>
          <table className="table">
            <thead>
              <tr>
                <th>Ziua</th>
                <th>Consultant</th>
                <th>Client</th>
                <th className="r">Minute, manual</th>
                <th className="r">Minute, ProofDeck</th>
                <th className="r">Aprobate fără editare</th>
                <th className="r">Editate</th>
                <th className="r">Respinse</th>
              </tr>
            </thead>
            <tbody>
              {EXAMPLE_WEEK.map((r) => (
                <tr key={r.day}>
                  <td>{r.day}</td>
                  <td>{r.who}</td>
                  <td>{r.client}</td>
                  <td className="r num">{formatRo(r.manual)}</td>
                  <td className="r num">{formatRo(r.proof)}</td>
                  <td className="r num">{formatRo(r.asIs)}%</td>
                  <td className="r num">{formatRo(r.edited)}</td>
                  <td className="r num">{formatRo(r.rejected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ padding: "10px 12px 14px", margin: 0, fontSize: 13 }}>
            Cifre inventate pentru a arăta forma tabelului. Pilotul le înlocuiește cu urmele reale ale consultanților.
          </p>
        </section>

        <section className="span6 panel" aria-labelledby="pilot-h">
          <h2 id="pilot-h">Planul pilotului, 30 de zile</h2>
          <div className="panel-body">
            <ul className="weeks">
              {PILOT.map((p) => (
                <li key={p.week}>
                  <b>{p.week}</b>
                  <span>{p.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="span6 panel" aria-labelledby="kpi-h">
          <h2 id="kpi-h">Cele 3 KPI-uri și țintele lor</h2>
          <div className="panel-body">
            <dl className="facts">
              <dt>Timp</dt>
              <dd>Minute pe raport: −50% față de metoda manuală.</dd>
              <dt>Calitate</dt>
              <dd>Afirmații aprobate fără editare: cel puțin 70%.</dd>
              <dt>Siguranță</dt>
              <dd>Cifre fără sursă ajunse la client: 0. Verificările o impun; urmele o confirmă.</dd>
            </dl>
            <p className="muted" style={{ fontSize: 14, margin: "14px 0 0" }}>
              Urmele stau în localStorage, în acest browser: {countNoun(traces.length, "raport", "rapoarte")} până acum.
            </p>
          </div>
        </section>

        <section className="span12 sheet print-area" aria-labelledby="ws-h">
          <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
            <span className="hd-row" style={{ alignSelf: "center" }}>
              <h3 id="ws-h">Atelier: următorul proces potrivit pentru AI</h3>
              <InfoButton id="adoptie.workshop" className="no-print" />
            </span>
            <span className="muted" style={{ fontSize: 14 }}>60–90 de minute, câte unul pentru fiecare companie din grup</span>
            <span style={{ flex: 1 }} />
            <button type="button" className="btn small no-print" onClick={printTemplate}>
              Tipărește șablonul
            </button>
          </div>
          <div className="fill-line">
            <span>Compania:</span>
            <span>Data:</span>
            <span>Participanți:</span>
          </div>
          <ol>
            <li>
              <b>Sarcinile repetitive.</b> Ce porniți din date sau din documente și terminați într-un raport, o prezentare sau un e-mail?
            </li>
            <li>
              <b>Tabelul.</b> Un rând pentru fiecare proces.
              <table className="score-table">
                <thead>
                  <tr>
                    {SCORE_COLUMNS.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 7].map((r) => (
                    <tr key={r}>
                      {SCORE_COLUMNS.map((c) => (
                        <td key={c} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="muted" style={{ fontSize: 12, lineHeight: "16px", marginTop: 4 }}>
                * Gemini Enterprise, Claude, ChatGPT, un AI intern sau niciunul.
              </div>
            </li>
            <li>
              <b>Scorul.</b> Valoare (ore economisite) × fezabilitate (datele există și se pot verifica). Unde riscul e mare, verificarea automată și aprobarea umană sunt obligatorii.
            </li>
            <li>
              <b>Procesul pentru pilot.</b> Alegem unul: un KPI de timp, unul de calitate și unul de adopție; un responsabil; data de start.
            </li>
            <li>
              <b>Limitele.</b> Ce date nu au voie să iasă din companie și ce instrument e aprobat.
            </li>
          </ol>
          <div className="sheet-foot">{PRINCIPLE}</div>
        </section>
      </div>
    </div>
  );
}
