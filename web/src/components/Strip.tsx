// The pipeline as a line with six stations (design.md, section 3). Full size on Flux;
// one compact line elsewhere, where the stations navigate. On first load the line fills
// segment by segment, 240 ms each (no animation under prefers-reduced-motion). The
// hover texts of AI, Verificări and Om describe the model chosen at the top, from the
// live review; Date, Calcule and Prezentare are the same for both models.

import { useLayoutEffect, useRef, useState } from "react";
import type { PipelineStage } from "../../../src/shared/contract";
import { countNoun, formatRo, seconds, shortModel, shortRange, splitCount } from "../lib/format";
import { hrefFor, type PageId } from "../lib/route";
import { useApp } from "../state";
import { StatusGlyph } from "./Glyphs";

let animatedOnce = false;

type State = "done" | "current" | "pending";

interface StationView {
  stage: PipelineStage;
  name: string;
  figure: string;
  sub: string;
  state: State;
  page: PageId;
  title: string;
}

function useStations(): { stations: StationView[]; verified: number; toCheck: number; blocked: number; spur: string | null } {
  const { run, modelRun, live, resolved, total, allResolved, slides } = useApp();
  const detail = (stage: PipelineStage) => run.pipeline.find((p) => p.stage === stage);
  const verified = live.filter((c) => c.status === "verified").length;
  const toCheck = live.filter((c) => c.status === "to_check").length;
  const blockedOpen = live.filter((c) => c.status === "blocked" && c.decision === null);
  const blocked = live.filter((c) => c.status === "blocked").length;
  const firstBlock = blockedOpen[0]?.checks.find((k) => k.status === "block");
  const spur = firstBlock
    ? `${blockedOpen.length === 1 ? "1 blocată" : `${blockedOpen.length} blocate`}: ${firstBlock.detail.replace(/\.$/, "")}`
    : null;
  const data = detail("data");
  const facts = detail("facts");
  const dataCount = splitCount(data?.count ?? formatRo(run.dataset.rows));
  const factsCount = splitCount(facts?.count ?? formatRo(run.facts.length));
  const model = shortModel(modelRun.label);
  const decided = (d: string) => live.filter((c) => c.decision?.decision === d).length;
  const rejected = decided("rejected");
  const repeated = live.filter((c) => c.checks.some((k) => k.id === "V6" && k.status === "block")).length;
  const injections = run.safety.injections.length;
  const injectionNote =
    injections === 0
      ? ""
      : repeated === 0
        ? ` Nicio afirmație nu repetă textul suspect din ${injections === 1 ? "numele unei campanii" : "date"}.`
        : ` ${countNoun(repeated, "afirmație repetă", "afirmații repetă")} textul suspect și ${repeated === 1 ? "e blocată" : "sunt blocate"} de V6.`;
  const stations: StationView[] = [
    {
      stage: "data",
      name: "Date",
      figure: dataCount.figure,
      sub: `${dataCount.noun || "rânduri"} GA4 și Ads · ${shortRange(run.dataset.from, run.dataset.to)}`,
      state: "done",
      page: "flux",
      title: data?.detail ?? "",
    },
    {
      stage: "facts",
      name: "Calcule",
      figure: factsCount.figure,
      sub: `${factsCount.noun || "fapte"} calculate de cod`,
      state: "done",
      page: "flux",
      title: facts?.detail ?? "",
    },
    {
      stage: "ai",
      name: "AI",
      figure: formatRo(total),
      sub: `${total === 1 ? "afirmație scrisă" : "afirmații scrise"} de ${model} · ${seconds(modelRun.latencyMs)}`,
      state: "done",
      page: "flux",
      title: run.meta.canned
        ? (detail("ai")?.detail ?? "")
        : `${modelRun.label} (${modelRun.provider}), fixat pe furnizorul producătorului, fără rezervă: a scris ${countNoun(total, "afirmație", "afirmații")} în ${seconds(modelRun.latencyMs)}.`,
    },
    {
      stage: "checks",
      name: "Verificări",
      figure: "",
      sub: "V1–V6 pe fiecare afirmație",
      state: "done",
      page: "verificare",
      title: `${modelRun.label}, V1–V6 pe fiecare afirmație. Verificate: ${formatRo(verified)} · De verificat: ${formatRo(toCheck)} · Blocate: ${formatRo(blocked)}.${injectionNote}`,
    },
    {
      stage: "review",
      name: allResolved ? "Om" : "Om · acum",
      figure: `${formatRo(resolved)} / ${formatRo(total)}`,
      sub: rejected > 0 ? `afirmații rezolvate, ${countNoun(rejected, "respinsă", "respinse")}` : "afirmații rezolvate",
      state: allResolved ? "done" : "current",
      page: "verificare",
      title: `Consultantul aprobă, editează sau respinge fiecare afirmație a lui ${modelRun.label}. Rezolvate: ${formatRo(resolved)} din ${formatRo(total)} · Aprobate: ${formatRo(decided("approved") + decided("confirmed"))} · Editate: ${formatRo(decided("edited"))} · Respinse: ${formatRo(rejected)}. La editare, verificările rulează din nou pe loc.`,
    },
    {
      stage: "deck",
      name: "Prezentare",
      figure: formatRo(slides.length),
      sub: allResolved ? "slide-uri, gata de export" : "slide-uri",
      state: allResolved ? "current" : "pending",
      page: "prezentare",
      title: detail("deck")?.detail ?? "",
    },
  ];
  return { stations, verified, toCheck, blocked, spur };
}

function GlyphCounts({ verified, toCheck, blocked, size = 14 }: { verified: number; toCheck: number; blocked: number; size?: number }) {
  return (
    <span className="glyphcount" aria-label={`${verified} verificate, ${toCheck} de verificat, ${blocked} blocate`}>
      <span>
        <StatusGlyph status="verified" size={size} decorative />
        {formatRo(verified)}
      </span>
      <span>
        <StatusGlyph status="to_check" size={size} decorative />
        {formatRo(toCheck)}
      </span>
      <span>
        <StatusGlyph status="blocked" size={size} decorative />
        {formatRo(blocked)}
      </span>
    </span>
  );
}

export function Strip() {
  const { stations, verified, toCheck, blocked, spur } = useStations();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1376);
  const [animate] = useState(() => !animatedOnce);
  useLayoutEffect(() => {
    animatedOnce = true;
    const el = box.current;
    if (!el) return;
    const fit = () => setWidth(Math.max(900, el.clientWidth - 64));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const y = 42;
  const xs = stations.map((_, i) => 40 + (i * (width - 80)) / (stations.length - 1));
  const reached = stations.map((s) => s.state !== "pending");
  const checksX = xs[3] ?? 0;

  return (
    <section className="strip" ref={box} aria-label="Fluxul raportului">
      <svg width={width} height={168} viewBox={`0 0 ${width} 168`} aria-hidden>
        {xs.slice(0, -1).map((x, i) => {
          const x2 = xs[i + 1] ?? x;
          const solid = reached[i + 1];
          return solid ? (
            <line
              key={i}
              x1={x}
              y1={y}
              x2={x2}
              y2={y}
              stroke="#0F1419"
              strokeWidth={4}
              pathLength={1}
              className={animate ? "seg-anim" : undefined}
              style={animate ? { animationDelay: `${i * 240}ms` } : undefined}
            />
          ) : (
            <line key={i} x1={x} y1={y} x2={x2} y2={y} stroke="#7D8794" strokeWidth={2} strokeDasharray="6 6" />
          );
        })}
        {spur && (
          <g className={animate ? "st-anim" : undefined} style={animate ? { animationDelay: `${4 * 240}ms` } : undefined}>
            <path d={`M ${checksX} ${y} L ${checksX} 150 L ${checksX + 14} 150`} fill="none" stroke="#C8331E" strokeWidth={3} />
            <rect x={checksX + 14} y={143} width={14} height={14} fill="#C8331E" />
          </g>
        )}
        {stations.map((s, i) => {
          const x = xs[i] ?? 0;
          const cls = animate ? "st-anim" : undefined;
          const style = animate ? { animationDelay: `${Math.max(0, i - 1) * 240 + (i > 0 ? 200 : 0)}ms` } : undefined;
          if (s.state === "current") {
            return (
              <g key={s.stage} className={cls} style={style}>
                <circle cx={x} cy={y} r={20} fill="#E7EEFD" />
                <circle cx={x} cy={y} r={13} fill="#fff" stroke="#0F1419" strokeWidth={4} />
              </g>
            );
          }
          if (s.state === "pending") return <circle key={s.stage} cx={x} cy={y} r={10} fill="#fff" stroke="#7D8794" strokeWidth={2} className={cls} style={style} />;
          return <circle key={s.stage} cx={x} cy={y} r={10} fill="#0F1419" className={cls} style={style} />;
        })}
      </svg>
      {stations.map((s, i) => {
        const x = (xs[i] ?? 0) + 32;
        const last = i === stations.length - 1;
        const left = s.stage === "checks" && spur ? x + 12 : last ? Math.min(x - 20, width + 64 - 32 - 150) : x - 20;
        return (
          <a key={s.stage} className={`station${s.state === "current" ? " now" : ""}`} style={{ left, width: last ? 150 : 220 }} href={hrefFor(s.page)} title={s.title}>
            <div className="name">{s.name}</div>
            <div className={`count${s.state === "pending" ? " pending" : ""}`}>
              {s.stage === "checks" ? <GlyphCounts verified={verified} toCheck={toCheck} blocked={blocked} /> : s.figure}
            </div>
            <div className="sub">{s.sub}</div>
          </a>
        );
      })}
      {spur && (
        <div className="spur-reason" style={{ left: checksX + 32 + 34 }}>
          {spur}
        </div>
      )}
    </section>
  );
}

export function CompactStrip() {
  const { stations, verified, toCheck, blocked } = useStations();
  return (
    <nav className="strip-compact" aria-label="Fluxul raportului">
      {stations.map((s, i) => (
        <span key={s.stage} style={{ display: "contents" }}>
          {i > 0 && <span className={`cline${s.state === "pending" ? " pending" : ""}`} aria-hidden />}
          <a className="cstation" href={hrefFor(s.page)} title={s.title}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden style={{ display: "block", flex: "none" }}>
              {s.state === "done" && <circle cx="7" cy="7" r="6" fill="#0F1419" />}
              {s.state === "current" && <circle cx="7" cy="7" r="5" fill="#fff" stroke="#0F1419" strokeWidth="3" />}
              {s.state === "pending" && <circle cx="7" cy="7" r="5.5" fill="#fff" stroke="#7D8794" strokeWidth="1.5" />}
            </svg>
            <span>{s.name.replace(" · acum", "")}</span>
            {s.stage === "checks" ? (
              <span className="num">
                <GlyphCounts verified={verified} toCheck={toCheck} blocked={blocked} size={12} />
              </span>
            ) : (
              <span className="num">{s.figure}</span>
            )}
          </a>
        </span>
      ))}
    </nav>
  );
}

