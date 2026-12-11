// Verificare: the claim list, the selected claim with its checks and actions, and the
// route of the selected number. Editing re-runs the checks from src/shared/checks.ts on
// every keystroke, with the run's own context; the numbers stay locked.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CHECK_NAMES, checkClaim, mutateText, type CheckId } from "../../../src/shared/checks";
import type { Check, ClaimSlot, ClaimStatus } from "../../../src/shared/contract";
import { statusStyles } from "../../../src/deck/theme";
import { CHECK_DEFINITIONS } from "../../../src/shared/definitions";
import { ClaimEditor, cleanText } from "../components/ClaimEditor";
import { InfoTip } from "../components/InfoTip";
import { CheckGlyph, StatusGlyph } from "../components/Glyphs";
import { ColHead, PageBand } from "../components/Heads";
import { NumberRoute } from "../components/NumberRoute";
import { causeRange, chipsOf, citedFacts, textParts } from "../lib/claim-text";
import { clock, countNoun, formatRo } from "../lib/format";
import { hrefFor } from "../lib/route";
import type { Decision, LiveClaim } from "../lib/review";
import { slideOf, useApp } from "../state";

const SLOT: Record<ClaimSlot, string> = {
  deck_title: "titlul prezentării",
  summary: "rezumat",
  insight_title: "titlu de slide",
  insight_text: "text",
  hypothesis: "ipoteză",
  recommendation: "recomandare",
  question: "întrebare pentru client",
};

const DECISION: Record<Decision, string> = {
  approved: "Aprobată",
  confirmed: "Confirmată și aprobată",
  edited: "Editată și aprobată",
  rejected: "Respinsă",
};

const GUIDE: Record<CheckId, string> = {
  V1: "Răspunsul modelului nu a respectat schema cerută.",
  V2: "Fiecare cifră trebuie să vină dintr-un fapt citat. Păstrează cifrele calculate sau scoate cifra nouă.",
  V3: "Afirmația citează un fapt care nu există în calcule.",
  V4: "Cifrele arată ce s-a schimbat, nu de ce. Formulează ca ipoteză („coincide cu…”) sau întreabă clientul.",
  V5: "Promptul a conținut un nume real, deci toată rularea e blocată.",
  V6: "Textul preia ceva din câmpul marcat ca suspect. Scoate cifra sau formularea.",
};

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
}

interface EditState {
  claimId: string;
  text: string;
  base: string;
  version: number;
  mutation: { from: string; to: string } | null;
}

export function Verificare({ param }: { param: string | null }) {
  const { run, live, liveById, decide, approveVerified, slides, checkCtx, modelRun, resetDemo } = useApp();
  const [selId, setSelId] = useState<string | null>(param);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [chipIndex, setChipIndex] = useState(0);
  const [factPick, setFactPick] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (param) setSelId(param);
  }, [param]);
  useEffect(() => setEdit(null), [modelRun.model]);

  const firstOpen = live.find((c) => c.decision === null) ?? live[0];
  const sel = (selId && liveById.get(selId)) || firstOpen || null;

  const select = useCallback((id: string) => {
    setSelId(id);
    setEdit(null);
    setChipIndex(0);
    setFactPick(null);
    window.history.replaceState(null, "", hrefFor("verificare", id));
  }, []);

  useEffect(() => {
    if (!sel) return;
    const el = listRef.current?.querySelector(`[data-claim="${sel.claim.id}"]`);
    if (el instanceof HTMLElement) el.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const nextOpen = useCallback(
    (fromId: string): string | null => {
      const i = live.findIndex((c) => c.claim.id === fromId);
      for (let k = 1; k <= live.length; k++) {
        const c = live[(i + k) % live.length];
        if (c && c.decision === null && c.claim.id !== fromId) return c.claim.id;
      }
      return null;
    },
    [live],
  );

  const editing = edit !== null && sel !== null && edit.claimId === sel.claim.id;
  const editResult = useMemo(
    () => (editing && sel ? checkClaim({ slot: sel.claim.slot, text: edit.text, factIds: sel.claim.factIds }, checkCtx) : null),
    [editing, sel, edit, checkCtx],
  );
  const status: ClaimStatus | null = sel ? (editResult?.status ?? sel.status) : null;
  const checks: Check[] = sel ? (editResult?.checks ?? sel.checks) : [];

  const approve = useCallback(() => {
    if (!sel || editing) return;
    if (sel.status === "blocked") return;
    if (sel.edited) {
      // Approving an edited claim keeps the person's text.
      decide(sel.claim.id, "edited", { text: sel.text, confirmed: sel.status === "to_check" });
    } else {
      decide(sel.claim.id, sel.status === "to_check" ? "confirmed" : "approved");
    }
    const n = nextOpen(sel.claim.id);
    if (n) select(n);
  }, [sel, editing, decide, nextOpen, select]);

  const reject = useCallback(() => {
    if (!sel || editing) return;
    decide(sel.claim.id, "rejected");
    const n = nextOpen(sel.claim.id);
    if (n) select(n);
  }, [sel, editing, decide, nextOpen, select]);

  const startEdit = useCallback(() => {
    if (!sel) return;
    setEdit({ claimId: sel.claim.id, text: sel.text, base: sel.text, version: 0, mutation: null });
  }, [sel]);

  const cancelEdit = useCallback(() => {
    setEdit(null);
    window.setTimeout(() => document.getElementById("btn-edit")?.focus(), 0);
  }, []);

  const saveEdit = useCallback(() => {
    if (!sel || !edit || !editResult) return;
    const text = cleanText(edit.text);
    if (editResult.status === "blocked") return;
    if (text === cleanText(edit.base)) {
      setEdit(null);
      return;
    }
    if (text === sel.claim.text) {
      // Back to the model's own sentence: no edit to keep.
      decide(sel.claim.id, sel.claim.status === "to_check" ? "confirmed" : "approved");
    } else {
      decide(sel.claim.id, "edited", { text, confirmed: editResult.status === "to_check" });
    }
    setEdit(null);
  }, [sel, edit, editResult, decide]);

  const mutate = useCallback(() => {
    if (!sel || !edit) return;
    const m = mutateText(edit.text, citedFacts(sel.claim.factIds, run.facts));
    setEdit({ ...edit, text: m.text, version: edit.version + 1, mutation: { from: m.from, to: m.to } });
  }, [sel, edit, run.facts]);

  // J/K move, A approves, E edits, R rejects; never while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing) {
        // Esc cancels the edit even when the focus left the editor.
        if (e.key === "Escape") {
          e.preventDefault();
          cancelEdit();
        }
        return;
      }
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!sel) return;
      const k = e.key.toLowerCase();
      const i = live.findIndex((c) => c.claim.id === sel.claim.id);
      if (k === "j" || k === "arrowdown") {
        const n = live[Math.min(live.length - 1, i + 1)];
        if (n) select(n.claim.id);
      } else if (k === "k" || k === "arrowup") {
        const n = live[Math.max(0, i - 1)];
        if (n) select(n.claim.id);
      } else if (k === "a") approve();
      else if (k === "e") startEdit();
      else if (k === "r") reject();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, sel, live, select, approve, startEdit, reject, cancelEdit]);

  const openVerified = live.filter((c) => c.decision === null && c.status === "verified").length;

  if (!sel || !status) {
    return (
      <div className="page">
        <p className="empty">Modelul nu a scris nicio afirmație.</p>
      </div>
    );
  }

  const text = editing ? edit.text : sel.text;
  const chips = chipsOf(text, sel.claim.factIds, run.facts);
  const v4 = checks.find((c) => c.id === "V4");
  const cause = v4?.status === "confirm" ? causeRange(text) : null;
  const parts = textParts(text, chips, cause);
  const factById = new Map(run.facts.map((f) => [f.id, f]));
  const cited = citedFacts(sel.claim.factIds, run.facts);
  const chip = chips[Math.min(chipIndex, Math.max(0, chips.length - 1))];
  const routeFact = chip ? (chip.factId ? (factById.get(chip.factId) ?? null) : null) : factPick ? (factById.get(factPick) ?? null) : (cited[0] ?? null);
  const routeRaw = chip ? chip.raw : routeFact?.display ?? null;
  const problem = checks.find((c) => c.status === "block") ?? checks.find((c) => c.status === "confirm");
  const slideNo = slideOf(slides, sel.claim.slideId);
  const before = new Map(sel.checks.map((c) => [c.id, c.status]));

  return (
    <div className="page page-fixed">
      <PageBand id="verificare.page" title="Verificare" />
      <div className="review">
        {/* The claim list */}
        <section className="col" aria-label="Afirmații">
          <ColHead
            id="verificare.list"
            label={
              <div className="label">
                Afirmații · {formatRo(live.length)} · {modelRun.label}
              </div>
            }
          />
          <div className="bulk">
            <button type="button" className="btn small" disabled={openVerified === 0} onClick={() => approveVerified()}>
              Aprobă toate cele verificate ({formatRo(openVerified)})
            </button>
          </div>
          <div className="col-scroll" ref={listRef} role="listbox" aria-label="Lista afirmațiilor">
            {live.map((c) => (
              <ClaimItem
                key={c.claim.id}
                c={c}
                status={editing && c.claim.id === sel.claim.id ? status : c.status}
                text={editing && c.claim.id === sel.claim.id ? edit.text : c.text}
                selected={c.claim.id === sel.claim.id}
                slideNo={slideOf(slides, c.claim.slideId)}
                onSelect={() => select(c.claim.id)}
              />
            ))}
          </div>
          <div className="col-foot">
            <span className="code">J</span> / <span className="code">K</span> mută selecția · <ResetButton onReset={resetDemo} />
          </div>
        </section>

        {/* The selected claim */}
        <section className="col" aria-label="Afirmația selectată">
          <div className="col-scroll" style={{ paddingBottom: 28 }}>
            <ColHead
              id="verificare.claim"
              label={
                <div className="label" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span>
                    Afirmația {sel.claim.id} · {slideNo ? `Slide ${slideNo}` : "scoasă din prezentare"} · {SLOT[sel.claim.slot]} ·
                  </span>
                  <span style={{ color: statusStyles[status].text }}>{statusStyles[status].label}</span>
                </div>
              }
            />

            {editing ? (
              <ClaimEditor
                text={edit.text}
                version={edit.version}
                cited={cited}
                onText={(t) => setEdit((e) => (e ? { ...e, text: t } : e))}
                onSave={saveEdit}
                onCancel={cancelEdit}
              />
            ) : (
              <p className="sentence">
                {parts.map((p, i) =>
                  p.chip !== null ? (
                    <button
                      key={i}
                      type="button"
                      className={`chip${chips[p.chip]?.factId ? "" : " bad"}${p.chip === chipIndex ? " focus" : ""}${p.cause ? " cause" : ""}`}
                      onClick={() => setChipIndex(p.chip ?? 0)}
                      title={chips[p.chip]?.factId ?? "Fără fapt calculat"}
                    >
                      {p.text}
                    </button>
                  ) : (
                    <span key={i} className={p.cause ? "cause" : undefined}>
                      {p.text}
                    </span>
                  ),
                )}
              </p>
            )}

            {editing && edit.mutation && (
              <p className="mutation-note">
                Test: {edit.mutation.from ? `„${edit.mutation.from}” a devenit „${edit.mutation.to}”` : `am adăugat „${edit.mutation.to}”`}, o cifră pe care niciun fapt nu o susține.
              </p>
            )}

            {problem && (
              <div className={`reason-box ${problem.status === "block" ? "bad" : "chk"}`} role={editing ? "status" : undefined}>
                <span style={{ marginTop: 2 }}>
                  <CheckGlyph status={problem.status} />
                </span>
                <div>
                  <b>
                    {problem.id} · {CHECK_NAMES[problem.id as CheckId] ?? problem.label}.
                  </b>{" "}
                  {problem.detail} {GUIDE[problem.id as CheckId] ?? ""}
                </div>
              </div>
            )}

            <div className="checks" aria-live="polite">
              {checks.map((c) => (
                <div key={c.id} className={`check${editing && before.get(c.id) !== c.status ? " changed" : ""}`}>
                  <span style={{ marginTop: 2 }}>
                    <CheckGlyph status={c.status} />
                  </span>
                  <span className="id">{c.id}</span>
                  <span>
                    {CHECK_NAMES[c.id as CheckId] ?? c.label}
                    {CHECK_DEFINITIONS[c.id as CheckId] && <InfoTip title={`${c.id} · ${CHECK_NAMES[c.id as CheckId]}`} text={CHECK_DEFINITIONS[c.id as CheckId]} align="left" />}: {c.detail}
                  </span>
                </div>
              ))}
            </div>

            {editing ? (
              <>
                <div className="actions">
                  <button type="button" className="btn primary" disabled={status === "blocked"} onClick={saveEdit} title={status === "blocked" ? "O verificare blochează textul: corectează-l sau anulează" : undefined}>
                    {status === "to_check" ? "Confirm și salvez" : "Salvează"}
                    <kbd>Enter</kbd>
                  </button>
                  <button type="button" className="btn" onClick={cancelEdit}>
                    Anulează<kbd>Esc</kbd>
                  </button>
                  <button type="button" className="btn" onClick={mutate}>
                    Schimbă o cifră (test)
                  </button>
                </div>
                <p className="hint">
                  Cifrele calculate rămân blocate: schimbi formularea, nu și numerele. O cifră nouă, scrisă de mână, nu trece de V2; o cauză („din cauza”, „datorită”) fără un calcul care s-o susțină cere confirmare (V4).
                </p>
              </>
            ) : (
              <>
                {sel.decision && (
                  <div className="decided">
                    <span>
                      <b>{DECISION[sel.decision.decision]}</b> la {clock(sel.decision.at)}
                      {sel.edited ? " · textul editat apare în prezentare" : ""}
                    </span>
                    <button type="button" className="linkbtn" onClick={() => decide(sel.claim.id, null)}>
                      Anulează decizia
                    </button>
                  </div>
                )}
                <div className="actions">
                  <button
                    type="button"
                    className="btn primary"
                    disabled={status === "blocked"}
                    onClick={approve}
                    title={status === "blocked" ? "O afirmație blocată nu se aprobă: edit-o până nu mai blochează nicio verificare sau respinge-o" : undefined}
                  >
                    {status === "to_check" ? "Confirm și aprob" : "Aprobă"}
                    <kbd>A</kbd>
                  </button>
                  <button type="button" className="btn" id="btn-edit" onClick={startEdit}>
                    Editează<kbd>E</kbd>
                  </button>
                  <button type="button" className="btn" onClick={reject}>
                    Respinge<kbd>R</kbd>
                  </button>
                </div>
                <p className="hint">
                  {status === "blocked"
                    ? "Blocată: nu se poate aproba. Editeaz-o până nu mai blochează nicio verificare sau respinge-o."
                    : "La editare, cifrele rămân blocate: poți schimba formularea, nu și numerele."}
                </p>
              </>
            )}
          </div>
        </section>

        {/* The route of the selected number */}
        <section className="col" aria-label="Traseul cifrei">
          <div className="col-scroll">
            <ColHead
              id="verificare.route"
              label={
                <div className="label">
                  Traseul cifrei
                  {routeRaw && (
                    <>
                      {" · "}
                      <span className="num" style={{ textTransform: "none", letterSpacing: 0, color: chip && !chip.factId ? "var(--bad-text)" : "var(--ink)" }}>
                        {routeRaw}
                      </span>
                    </>
                  )}
                </div>
              }
            >
              {chips.length === 0 && cited.length > 0 && (
                <div className="factpick" role="group" aria-label="Faptele citate">
                  {cited.map((f) => (
                    <button key={f.id} type="button" aria-pressed={routeFact?.id === f.id} onClick={() => setFactPick(f.id)}>
                      {f.id}
                    </button>
                  ))}
                </div>
              )}
            </ColHead>
            {chips.length === 0 && cited.length === 0 ? (
              <p className="muted" style={{ padding: "8px 24px", fontSize: 14 }}>
                Afirmația nu conține cifre și nu citează fapte: V2 nu are ce verifica.
              </p>
            ) : (
              <NumberRoute fact={routeFact} raw={routeRaw} />
            )}
            {chips.length > 1 && (
              <p className="muted" style={{ padding: "0 24px", fontSize: 13 }}>
                {countNoun(chips.length, "cifră", "cifre")} în afirmație; apasă pe o cifră pentru traseul ei.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function ClaimItem({ c, status, text, selected, slideNo, onSelect }: { c: LiveClaim; status: ClaimStatus; text: string; selected: boolean; slideNo: number | null; onSelect: () => void }) {
  return (
    <button type="button" role="option" aria-selected={selected} data-claim={c.claim.id} className={`item${c.decision?.decision === "rejected" ? " rejected" : ""}`} onClick={onSelect}>
      <span style={{ marginTop: 2 }}>
        <StatusGlyph status={status} size={16} />
      </span>
      <span style={{ minWidth: 0 }}>
        <span className="text">{text}</span>
        <span className="meta" style={{ display: "block" }}>
          <span className="code">{c.claim.id}</span> · {slideNo ? `Slide ${slideNo}` : "în afara prezentării"} · {SLOT[c.claim.slot]}
          {c.decision ? (
            <>
              {" · "}
              <b style={{ color: c.decision.decision === "rejected" ? "var(--bad-text)" : "var(--ink)" }}>{DECISION[c.decision.decision]}</b>
            </>
          ) : null}
        </span>
      </span>
    </button>
  );
}

export function ResetButton({ onReset, className = "linkbtn" }: { onReset: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        if (armed) {
          onReset();
          setArmed(false);
        } else setArmed(true);
      }}
    >
      {armed ? "Apasă din nou pentru resetare" : "Resetează demonstrația"}
    </button>
  );
}
