// Prezentare: the reviewed deck (edits in, rejected claims out), drawn by the same layout
// engine as the .pptx. Thumbnails with each slide's worst status, the 960 x 540 canvas,
// and a rail with the slide's claims and the fact references that jump to the sources.

import { useEffect, useMemo, useState } from "react";
import { SlidePreview, SlideThumbnail } from "../../../src/deck/preview/index";
import { slideClaimIds, slideName } from "../../../src/deck/layout/index";
import { refLabel } from "../../../src/deck/layout/format";
import type { Slide } from "../../../src/shared/contract";
import { StatusGlyph } from "../components/Glyphs";
import { ColHead, PageBand } from "../components/Heads";
import { InfoButton } from "../components/Info";
import { hrefFor } from "../lib/route";
import { useApp } from "../state";

function footnotesOf(slide: Slide, claimId: string): number[] {
  const texts =
    slide.type === "title"
      ? [slide.title]
      : slide.type === "summary" || slide.type === "recommendations"
        ? slide.items
        : slide.type === "insight"
          ? [slide.title, slide.body, slide.hypothesis]
          : slide.type === "next"
            ? slide.questions
            : [];
  return texts.find((t) => t?.claimId === claimId)?.footnotes ?? [];
}

/** The fact ids behind a claim: the first four, then the rest on demand. */
function FactIds({ ids }: { ids: string[] }) {
  const [open, setOpen] = useState(false);
  const shown = open ? ids : ids.slice(0, 4);
  return (
    <ul className="code" style={{ listStyle: "none", margin: "6px 0 0", padding: 0, fontSize: 12, lineHeight: "17px", color: "var(--ink3)", overflowWrap: "anywhere" }}>
      {shown.map((id) => (
        <li key={id}>{id}</li>
      ))}
      {ids.length > 4 && (
        <li>
          <button type="button" className="linkbtn" style={{ fontSize: 12 }} onClick={() => setOpen((o) => !o)}>
            {open ? "mai puține" : `încă ${ids.length - 4}`}
          </button>
        </li>
      )}
    </ul>
  );
}

export function Prezentare({ param }: { param: string | null }) {
  const { run, deck, slides, statuses, liveById, allResolved, exportFileName, exportPptx, exporting, resolved, total } = useApp();
  const [showProv, setShowProv] = useState(false);
  const current = slides.find((s) => s.id === param) ?? slides[0];
  const index = current ? slides.indexOf(current) : 0;

  const noteSlide = useMemo(() => {
    const m = new Map<number, { slideId: string; factId: string }>();
    for (const s of slides) if (s.type === "sources") for (const n of s.notes) m.set(n.n, { slideId: s.id, factId: n.factId });
    return m;
  }, [slides]);

  const go = (id: string) => {
    window.location.hash = hrefFor("prezentare", id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key.toLowerCase() === "j") {
        const n = slides[Math.min(slides.length - 1, index + 1)];
        if (n) go(n.id);
        e.preventDefault();
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key.toLowerCase() === "k") {
        const n = slides[Math.max(0, index - 1)];
        if (n) go(n.id);
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides, index]);

  useEffect(() => {
    const el = document.querySelector(`[data-thumb="${current?.id ?? ""}"]`);
    if (el instanceof HTMLElement) el.scrollIntoView({ block: "nearest" });
  }, [current?.id]);

  if (!current) return <div className="page" />;
  const claimIds = slideClaimIds(current);
  const notes = current.type === "sources" ? current.notes : [];

  return (
    <div className="page page-fixed">
      <PageBand id="prezentare.page" title="Prezentare" />
      <div className="deckview">
        <nav className="thumbs" aria-label="Slide-uri">
          <ol>
            {slides.map((s, i) => (
              <li key={s.id} data-thumb={s.id}>
                <div className="n">
                  {i + 1}. {s.type === "sources" ? "Surse" : s.type === "insight" ? "Constatare" : s.type === "title" ? "Titlu" : s.type === "summary" ? "Pe scurt" : s.type === "kpis" ? "Indicatori" : s.type === "recommendations" ? "Recomandări" : "Pașii următori"}
                </div>
                <SlideThumbnail slide={s} deck={deck} series={run.series} facts={run.facts} claimStatuses={statuses} index={i + 1} selected={s.id === current.id} onClick={() => go(s.id)} />
              </li>
            ))}
          </ol>
        </nav>

        <div className="stage">
          <div className="stage-bar">
            <span className="num">
              Slide {index + 1} / {slides.length}
            </span>
            <span className="hd-row">
              <label className="toggle">
                <input type="checkbox" checked={showProv} onChange={(e) => setShowProv(e.target.checked)} />
                Arată proveniența
              </label>
              <InfoButton id="prezentare.provenance" />
            </span>
          </div>
          <div className="stage-inner canvas-frame">
            <SlidePreview slide={current} deck={deck} series={run.series} facts={run.facts} showProvenance={showProv} />
          </div>
          <div className="stage-bar">
            <button type="button" className="btn small" disabled={index === 0} onClick={() => slides[index - 1] && go(slides[index - 1]!.id)}>
              Slide-ul anterior
            </button>
            <button type="button" className="btn small" disabled={index >= slides.length - 1} onClick={() => slides[index + 1] && go(slides[index + 1]!.id)}>
              Slide-ul următor
            </button>
            <span style={{ flex: 1 }} />
            {allResolved ? (
              <button type="button" className="btn small primary" disabled={exporting} onClick={() => void exportPptx()}>
                {exporting ? "Se generează…" : `Exportă ${exportFileName}`}
              </button>
            ) : (
              <span className="muted" style={{ fontSize: 14 }}>
                Exportul se activează după ce toate afirmațiile sunt rezolvate ({resolved} / {total}).{" "}
                <a href={hrefFor("verificare")}>Deschide Verificare</a>
              </span>
            )}
          </div>
        </div>

        <aside className="rail" aria-label="Afirmațiile slide-ului">
          <ColHead id="prezentare.rail" label={<div className="label">{current.type === "sources" ? "Faptele de pe slide" : `Afirmații pe slide · ${claimIds.length}`}</div>}>
            {(current.type === "sources" || claimIds.length === 0) && <div style={{ fontSize: 14, lineHeight: "20px", marginTop: 6 }}>{slideName(current)}</div>}
          </ColHead>
          {current.type === "sources"
            ? notes.map((n) => (
                <div className="rail-item" key={n.n}>
                  <span className="code" style={{ fontWeight: 700 }}>
                    {refLabel(n.n)}
                  </span>{" "}
                  <span className="code" style={{ fontSize: 12, color: "var(--ink3)" }}>
                    {n.factId}
                  </span>
                  <div>
                    {n.label}: <span className="num">{n.display}</span>
                  </div>
                </div>
              ))
            : claimIds.map((id) => {
                const c = liveById.get(id);
                if (!c) return null;
                const refs = footnotesOf(current, id);
                return (
                  <div className="rail-item" key={id}>
                    <div style={{ display: "flex", gap: 8 }}>
                      <span style={{ marginTop: 2 }}>
                        <StatusGlyph status={c.status} size={14} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div>{c.text}</div>
                        <div className="refs">
                          <a className="code" style={{ fontSize: 12 }} href={hrefFor("verificare", id)}>
                            {id}
                          </a>
                          {refs.map((n) => {
                            const target = noteSlide.get(n);
                            return (
                              <button key={n} type="button" className="ref" title={target?.factId} onClick={() => target && go(target.slideId)}>
                                {refLabel(n)}
                              </button>
                            );
                          })}
                        </div>
                        {refs.length > 0 && <FactIds ids={refs.map((n) => noteSlide.get(n)?.factId).filter((x): x is string => Boolean(x))} />}
                      </div>
                    </div>
                  </div>
                );
              })}
          {current.type !== "sources" && claimIds.length === 0 && (
            <p className="muted" style={{ padding: "8px 16px", fontSize: 14 }}>
              Slide-ul nu conține text scris de model: cifrele vin direct din calcule.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
