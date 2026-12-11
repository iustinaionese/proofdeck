// Despre: the principle, data safety (only what docs/research/domain.md states with a
// source), the models and their costs, the limits, how to run it, and the reset.

import { PageHead, PanelHead } from "../components/Heads";
import { countNoun, formatRo, seconds, usd } from "../lib/format";
import { useApp } from "../state";
import { ResetButton } from "./Verificare";

function Src({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: 13 }}>
      {children}
    </a>
  );
}

export function Despre() {
  const { run, evalData, resetDemo, traces } = useApp();
  const injection = run.safety.injections[0];
  return (
    <div className="page">
      <div className="grid12">
        <PageHead id="despre.page" className="span12" title="Codul calculează, AI-ul explică, verificările păzesc, omul aprobă." />

        <section className="span6 panel prose" aria-labelledby="safety-h">
          <h2 id="safety-h">Siguranța datelor</h2>
          <div className="panel-body">
            <p>
              <b>Pseudonime înainte de model.</b> Clientul și campaniile cu nume de marcă primesc pseudonime ({countNoun(run.safety.pseudonyms.length, "pseudonim", "pseudonime")} în această rulare). Promptul trimis modelului a conținut{" "}
              {formatRo(run.safety.realNamesInPrompt)} nume reale (V5). Numele reale revin abia în prezentare, după verificări.
            </p>
            <p>
              <b>Furnizor fixat, fără rezervă.</b> Gemini rulează doar pe Google Vertex AI, Claude doar pe Anthropic, prin OpenRouter, cu rezerva oprită: dacă furnizorul fixat nu răspunde, cererea eșuează și nu trece la alt furnizor.
            </p>
            <p>
              <b>Testul de injecție.</b> {injection ? `Un nume de campanie conține o instrucțiune: „${injection.text}”. ` : ""}Detectorul marchează textul, modelul îl primește o singură dată, încadrat ca date, iar V6 blochează orice afirmație care îi repetă cifra sau formularea.
            </p>
            <p>
              <b>Date agregate, nu date personale.</b> Rândurile GA4 agregate (zi × canal × dispozitiv) nu sunt date personale când nimeni nu poate fi identificat: datele anonime și statistice sunt în afara GDPR, iar pragurile GA4 împiedică deducerea identității.{" "}
              <Src href="https://gdpr-info.eu/recitals/no-26/">GDPR, considerentul 26</Src> · <Src href="https://support.google.com/analytics/answer/9383630">Ajutor Google Analytics</Src>
            </p>
            <p>
              Exporturile pe evenimente, cu ID-uri de client sau de utilizator, sunt date personale pseudonimizate; nu intră în prompturi. <Src href="https://gdpr-info.eu/recitals/no-30/">GDPR, considerentul 30</Src>
            </p>
            <p>
              Datele despre persoane juridice, inclusiv numele firmelor, sunt în afara GDPR; le pseudonimizăm oricum, pentru confidențialitate. <Src href="https://gdpr-info.eu/recitals/no-14/">GDPR, considerentul 14</Src>
            </p>
            <p>
              Anthropic: acordul de prelucrare a datelor face parte din Termenii comerciali și conținutul clienților nu e folosit la antrenare. <Src href="https://www.anthropic.com/legal/commercial-terms">Anthropic, Termeni comerciali</Src>
            </p>
          </div>
        </section>

        <div className="span6 stack">
          <section className="panel" aria-labelledby="models-h">
            <PanelHead id="despre.models" headingId="models-h">
              Modele și costuri
            </PanelHead>
            <table className="table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th className="r">Raportul Demo Living</th>
                  <th className="r">Pe raport, în test</th>
                  <th className="r">Mediana latenței</th>
                </tr>
              </thead>
              <tbody>
                {evalData.models.map((m) => {
                  const r = run.runs.find((x) => x.model === m.model);
                  return (
                    <tr key={m.model}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{m.label}</div>
                        <div className="muted" style={{ fontSize: 12, lineHeight: "16px" }}>
                          {r?.provider ?? m.model}
                        </div>
                      </td>
                      <td className="r num">{r ? `${usd(r.costUsd)} · ${seconds(r.latencyMs)}` : "fără rulare"}</td>
                      <td className="r num">{usd(m.costPerReportUsd)}</td>
                      <td className="r num">{seconds(m.p50LatencyMs)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted" style={{ padding: "10px 12px 14px", margin: 0, fontSize: 13 }}>
              Testul: {countNoun(evalData.scenarios, "client sintetic", "clienți sintetici")} × {countNoun(evalData.models.length, "model", "modele")}, cost total {usd(evalData.models.reduce((s, m) => s + m.costUsd, 0))}.
            </p>
          </section>

          <section className="panel prose" aria-labelledby="limits-h">
            <h2 id="limits-h">Limite</h2>
            <div className="panel-body">
              <ul>
                <li>Datele sunt sintetice: clienții, campaniile și cifrele sunt generate, cu povești plantate.</li>
                <li>Pornește de la un export GA4, nu încă de la BigQuery.</li>
                <li>Răspunsurile înregistrate ale modelelor se reiau fără cheie; un apel nou cere o cheie OpenRouter.</li>
                <li>Verificările prind cifrele fără sursă și cauzele nedovedite, nu orice judecată greșită. De aceea aprobă un om.</li>
              </ul>
            </div>
          </section>

          <section className="panel prose" aria-labelledby="run-h">
            <h2 id="run-h">Cum rulezi</h2>
            <div className="panel-body">
              <ul>
                <li>
                  <span className="cmd">npm install</span>, apoi <span className="cmd">npm run build:data</span>: datele, faptele, rapoartele și testul, din înregistrări, fără cheie.
                </li>
                <li>
                  <span className="cmd">npm run dev</span>: această interfață. <span className="cmd">npm run build:web</span> o construiește static.
                </li>
                <li>
                  <span className="cmd">npm test</span> și <span className="cmd">npm run typecheck</span>: testele și tipurile.
                </li>
                <li>
                  <span className="cmd">npm run build:data -- --mode live</span>: apeluri noi la modele, cu cheia OpenRouter în fișierul .env al proiectului.
                </li>
              </ul>
            </div>
          </section>

          <section className="panel" aria-labelledby="reset-h">
            <h2 id="reset-h">Demonstrația</h2>
            <div className="panel-body" style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <ResetButton onReset={resetDemo} className="btn small" />
              <span className="muted" style={{ fontSize: 14 }}>
                Șterge deciziile de revizuire și urmele ({countNoun(traces.length, "urmă", "urme")}) din acest browser.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
