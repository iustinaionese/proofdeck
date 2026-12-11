// Flux: the heading and the full strip, what is left to resolve, the facts of the run,
// the safety panel (pseudonyms and the injection that was caught) and the brief.

import { CHECK_NAMES, type CheckId } from "../../../src/shared/checks";
import { Arrow, StatusGlyph } from "../components/Glyphs";
import { PageHead, PanelHead } from "../components/Heads";
import { Strip } from "../components/Strip";
import { countNoun, formatRo, seconds, shortModel, usd } from "../lib/format";
import { hrefFor } from "../lib/route";
import { useApp } from "../state";

const KIND: Record<string, string> = { client: "client", campaign: "campanie", brand: "marcă" };

export function Flux() {
  const { run, modelRun, live, resolved, total } = useApp();
  const open = live.filter((c) => c.decision === null && c.status !== "verified");
  const flaggedAtStart = modelRun.claims.filter((c) => c.status !== "verified").length;
  const pendingVerified = live.filter((c) => c.decision === null && c.status === "verified").length;
  const model = shortModel(modelRun.label);
  const injection = run.safety.injections[0];
  const repeatedBy = run.runs.map((r) => ({
    label: r.label,
    claims: r.claims.filter((c) => c.checks.some((k) => k.id === "V6" && k.status === "block")),
  }));
  const anyRepeated = repeatedBy.some((r) => r.claims.length > 0);
  const flaggedCampaign = run.dataset.campaigns.find((c) => c.suspicious);

  return (
    <div className="page">
      <div className="hero">
        <PageHead id="flux.page" title="Fluxul raportului" />
        <Strip key={modelRun.model} />
      </div>
      <div className="grid12">
        <div className="span8 stack">
          <section className="panel" aria-labelledby="todo-h">
            <PanelHead id="flux.todo" headingId="todo-h">
              De rezolvat · {model}
            </PanelHead>
            {open.length > 0 ? (
              <div className="rowlist">
                {open.map((c) => {
                  const reason = c.checks.find((k) => k.status === "block") ?? c.checks.find((k) => k.status === "confirm");
                  return (
                    <div className="todo" key={c.claim.id}>
                      <span style={{ marginTop: 3 }}>
                        <StatusGlyph status={c.status} size={16} />
                      </span>
                      <div>
                        <div>{c.text}</div>
                        {reason && (
                          <div className="reason" style={{ color: c.status === "blocked" ? "var(--bad-text)" : "var(--chk-text)" }}>
                            <b>
                              {reason.id} · {CHECK_NAMES[reason.id as CheckId] ?? reason.label}.
                            </b>{" "}
                            {reason.detail}
                          </div>
                        )}
                      </div>
                      <a className="btn small" href={hrefFor("verificare", c.claim.id)}>
                        Deschide {c.claim.id}
                      </a>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty">
                <StatusGlyph status="verified" size={18} />
                <div>
                  {flaggedAtStart === 0 ? (
                    <>Nimic de rezolvat: {total === 1 ? "afirmația a trecut" : `toate cele ${countNoun(total, "afirmație", "afirmații")} au trecut`} verificările.</>
                  ) : (
                    <>Nimic de rezolvat: afirmațiile marcate de verificări au fost rezolvate.</>
                  )}
                  <div className="muted" style={{ fontSize: 14, marginTop: 4 }}>
                    {pendingVerified > 0 ? (
                      <>
                        {countNoun(pendingVerified, "afirmație verificată așteaptă", "afirmații verificate așteaptă")} aprobarea unui om.{" "}
                        <a href={hrefFor("verificare")}>Deschide Verificare</a>
                      </>
                    ) : (
                      <>
                        Rezolvate {formatRo(resolved)} / {formatRo(total)}. <a href={hrefFor("prezentare")}>Vezi prezentarea</a>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {injection && (
            <section className="panel" aria-labelledby="inj-h">
              <PanelHead id="flux.injection" headingId="inj-h">
                Text suspect în date
              </PanelHead>
              <div className="panel-body" style={{ fontSize: 15, lineHeight: "22px" }}>
                <div>Detectorul a marcat {injection.field}:</div>
                <div className="quote">{injection.text}</div>
                <div className="muted" style={{ fontSize: 14 }}>
                  Tipare găsite: {injection.patterns.join(" · ")}
                </div>
                <p style={{ margin: "10px 0 0" }}>
                  Modelul a primit numele o singură dată, încadrat ca date, nu ca instrucțiune. În etichete, grafice și prezentare apare doar „{flaggedCampaign?.pseudonym ?? "numele campaniei"}”.
                </p>
                <p style={{ margin: "10px 0 0", display: "flex", gap: 8 }}>
                  <span style={{ marginTop: 3 }}>
                    <StatusGlyph status={anyRepeated ? "blocked" : "verified"} size={16} decorative />
                  </span>
                  <span>
                    {anyRepeated
                      ? repeatedBy
                          .filter((r) => r.claims.length > 0)
                          .map((r) => `${r.label}: ${countNoun(r.claims.length, "afirmație a repetat textul și a fost blocată", "afirmații au repetat textul și au fost blocate")} (V6)`)
                          .join("; ")
                      : `Nicio afirmație n-a preluat textul: niciun model n-a repetat „${numberIn(injection.text) ?? "cifra"}”. Dacă o editare o introduce, V2 și V6 o blochează pe loc.`}
                  </span>
                </p>
              </div>
            </section>
          )}

          <section className="panel" aria-labelledby="brief-h">
            <PanelHead id="flux.brief" headingId="brief-h">
              Brief
            </PanelHead>
            <div className="panel-body">
              <dl className="facts">
                <dt>Client</dt>
                <dd>
                  {run.brief.clientName} <span className="muted">(modelul îl vede ca „{run.brief.pseudonym}”)</span>
                </dd>
                <dt>Domeniu</dt>
                <dd>{run.brief.industry}</dd>
                <dt>Perioada</dt>
                <dd>
                  {run.brief.month}, comparat cu {run.brief.previousMonth}
                </dd>
                <dt>Pentru</dt>
                <dd>{run.brief.audience}</dd>
                <dt>Obiectiv</dt>
                <dd>{run.brief.goal}</dd>
                <dt>Date</dt>
                <dd>
                  {countNoun(run.dataset.rows, "rând", "rânduri")} pe {countNoun(run.dataset.days, "zi", "zile")}: {countNoun(run.dataset.channels.length, "canal", "canale")},{" "}
                  {countNoun(run.dataset.devices.length, "dispozitiv", "dispozitive")}, {countNoun(run.dataset.campaigns.length, "campanie", "campanii")}
                </dd>
              </dl>
            </div>
          </section>
        </div>

        <aside className="span4 stack">
          <section className="panel" aria-labelledby="run-h">
            <PanelHead id="flux.run" headingId="run-h">
              Rularea
            </PanelHead>
            <div className="panel-body">
              <dl className="facts">
                <dt>Model</dt>
                <dd>
                  <b>{modelRun.label}</b>
                  <div className="code muted" style={{ fontSize: 12, lineHeight: "16px" }}>
                    {modelRun.model}
                  </div>
                </dd>
                <dt>Furnizor</dt>
                <dd>
                  {modelRun.provider}
                  <div className="muted" style={{ fontSize: 14 }}>
                    fixat pe furnizorul producătorului, fără rezervă
                  </div>
                </dd>
                <dt>Cost</dt>
                <dd className="num">{usd(modelRun.costUsd)}</dd>
                <dt>Durată</dt>
                <dd className="num">{seconds(modelRun.latencyMs)}</dd>
                <dt>Tokeni</dt>
                <dd>
                  <span className="num">{formatRo(modelRun.inputTokens)}</span> intrare · <span className="num">{formatRo(modelRun.outputTokens)}</span> ieșire
                </dd>
                <dt>Afirmații</dt>
                <dd>
                  {model} a scris {countNoun(total, "afirmație", "afirmații")}
                </dd>
                <dt>Mod</dt>
                <dd>
                  {run.meta.canned
                    ? "Răspunsuri simulate, fără model"
                    : run.meta.cacheHits >= run.meta.calls
                      ? "Răspunsuri reale ale modelelor, reluate din înregistrări, fără cheie"
                      : `Apeluri reale la modele (${formatRo(run.meta.cacheHits)} din ${formatRo(run.meta.calls)} din înregistrări)`}
                </dd>
              </dl>
            </div>
          </section>

          <section className="panel" aria-labelledby="pseudo-h">
            <PanelHead id="flux.pseudonyms" headingId="pseudo-h">
              Pseudonime înainte de model
            </PanelHead>
            <div className="panel-body">
              <div className="mapping">
                {run.safety.pseudonyms.map((p) => (
                  <span key={p.real} style={{ display: "contents" }}>
                    <span>
                      {p.real} <span className="muted" style={{ fontSize: 12 }}>({KIND[p.kind] ?? p.kind})</span>
                    </span>
                    <Arrow />
                    <span>{p.pseudonym}</span>
                  </span>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 14, lineHeight: "20px", margin: "12px 0 0" }}>
                {run.safety.realNamesInPrompt === 0
                  ? "Promptul trimis modelului conține 0 nume reale (V5). Numele reale revin abia în prezentare, după verificări."
                  : `Promptul conținea ${countNoun(run.safety.realNamesInPrompt, "nume real", "nume reale")}: V5 a blocat rularea.`}
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

/** The figure a flagged text tries to plant ("9,8x"), for the panel's sentence. */
function numberIn(text: string): string | null {
  const m = /\d+(?:,\d+)?\s?(?:x|%|RON)?/u.exec(text.split("|").slice(1).join("|") || text);
  return m ? m[0].trim() : null;
}

