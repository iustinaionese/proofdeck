// The shell: data loading, the 56 px top bar, the sample-data banner, the compact pipeline
// strip (Flux draws the full one under its own heading) and the six pages behind hash routes.

import { useEffect, useState } from "react";
import { Wordmark } from "./components/Glyphs";
import { CompactStrip } from "./components/Strip";
import { DataError, loadData, type Loaded } from "./lib/data";
import { countNoun, formatRo } from "./lib/format";
import { PAGES, hrefFor, useHashRoute } from "./lib/route";
import { Adoptie } from "./pages/Adoptie";
import { Despre } from "./pages/Despre";
import { Flux } from "./pages/Flux";
import { Prezentare } from "./pages/Prezentare";
import { Test } from "./pages/Test";
import { Verificare } from "./pages/Verificare";
import { AppProvider, useApp } from "./state";

export function App() {
  const [state, setState] = useState<{ data: Loaded } | { error: DataError } | null>(null);
  useEffect(() => {
    loadData()
      .then((data) => setState({ data }))
      .catch((e: unknown) => setState({ error: e instanceof DataError ? e : new DataError("Datele nu au putut fi încărcate.", String(e)) }));
  }, []);
  if (state === null) {
    return (
      <div className="error-screen" style={{ borderLeftColor: "var(--rule)" }}>
        Se încarcă datele rulării…
      </div>
    );
  }
  if ("error" in state) {
    return (
      <div className="error-screen" role="alert">
        <h1 className="h-section">{state.error.message}</h1>
        {state.error.detail && (
          <p className="code" style={{ marginTop: 12, fontSize: 14 }}>
            {state.error.detail}
          </p>
        )}
        <p style={{ marginTop: 12, color: "var(--ink2)" }}>
          Aplicația citește <span className="cmd">./data/run.json</span> și <span className="cmd">./data/eval.json</span>, scrise de <span className="cmd">npm run build:data</span>.
        </p>
      </div>
    );
  }
  return (
    <AppProvider run={state.data.run} evalData={state.data.evalData}>
      <Shell />
    </AppProvider>
  );
}

function Header() {
  const route = useHashRoute();
  const { run, modelRun, setModel, live, resolved, total, allResolved, exportPptx, exporting, exportFileName } = useApp();
  const rejected = live.filter((c) => c.decision?.decision === "rejected").length;
  const reason = allResolved ? `Descarcă ${exportFileName}` : "Se activează când toate afirmațiile sunt rezolvate";
  return (
    <header className="topbar">
      <a className="wordmark" href={hrefFor("flux")}>
        <Wordmark />
        ProofDeck
      </a>
      <div className="crumb">
        <b>{run.brief.clientName}</b>
        <span>Raport pentru {run.brief.month}</span>
      </div>
      <nav className="tabs" aria-label="Pagini">
        {PAGES.map((p) => (
          <a key={p.id} className="tab" href={hrefFor(p.id)} aria-current={route.page === p.id ? "page" : undefined}>
            {p.label}
          </a>
        ))}
      </nav>
      <div className="spacer" />
      <div className="seg" role="group" aria-label="Modelul">
        {run.runs.map((r) => (
          <button key={r.model} type="button" aria-pressed={r.model === modelRun.model} onClick={() => setModel(r.model)}>
            {r.label}
          </button>
        ))}
      </div>
      <div className="export">
        <button type="button" className="btn small primary" disabled={!allResolved || exporting} onClick={() => void exportPptx()} title={reason} aria-describedby="export-note">
          {exporting ? "Se generează…" : "Exportă .pptx"}
        </button>
        <div className="export-note" id="export-note">
          <b className="num">
            {formatRo(resolved)} / {formatRo(total)}
          </b>{" "}
          rezolvate{rejected > 0 && `, ${countNoun(rejected, "respinsă", "respinse")}`}
          <div className="long">{allResolved ? "Gata de export" : "Exportul așteaptă rezolvarea tuturor"}</div>
        </div>
      </div>
    </header>
  );
}

function Shell() {
  const route = useHashRoute();
  const { canned, exportError } = useApp();
  useEffect(() => {
    const page = PAGES.find((p) => p.id === route.page);
    document.title = `${page?.label ?? "ProofDeck"} · ProofDeck`;
  }, [route.page]);
  return (
    <div className="app">
      <Header />
      {canned && (
        <div className="banner" role="status">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden style={{ display: "block", flex: "none" }}>
            <circle cx="8" cy="8" r="6.5" fill="#fff" stroke="#9A6A00" strokeWidth="2" />
          </svg>
          Date de probă: răspunsurile nu vin de la un model
        </div>
      )}
      {exportError && (
        <div className="banner" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad-text)" }}>
          {exportError}
        </div>
      )}
      {route.page !== "flux" && <CompactStrip />}
      <Page page={route.page} param={route.param} />
    </div>
  );
}

function Page({ page, param }: { page: string; param: string | null }) {
  switch (page) {
    case "verificare":
      return <Verificare param={param} />;
    case "prezentare":
      return <Prezentare param={param} />;
    case "test":
      return <Test />;
    case "adoptie":
      return <Adoptie />;
    case "despre":
      return <Despre />;
    default:
      return <Flux />;
  }
}

