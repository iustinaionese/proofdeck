// The "i" next to a page, a panel, a table or a number: a click opens a short panel with
// what it shows, how it is calculated, why it is there and where the code lives. Texts
// come from SECTION_DEFINITIONS in src/shared/definitions.ts. The panel is portalled to
// <body>, so columns that clip their content cannot cut it off, and only one is open at a
// time. Menus and popovers are the only elements allowed a shadow (design.md, section 2).

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SECTION_DEFINITIONS, type SectionId } from "../../../src/shared/definitions";

const OPEN_EVENT = "proofdeck:info-open";
const MARGIN = 12;
const MAX_WIDTH = 400;

/** The visible page size, without scrollbars, so the panel never slides under one. */
const viewport = () => ({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight });
const panelWidth = () => Math.min(MAX_WIDTH, viewport().w - 2 * MARGIN);

export function InfoButton({ id, className = "" }: { id: SectionId; className?: string }) {
  const d = SECTION_DEFINITIONS[id];
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const place = useCallback(() => {
    const b = button.current?.getBoundingClientRect();
    const p = panel.current;
    if (!b || !p) return;
    const { w: vw, h: vh } = viewport();
    const width = panelWidth();
    p.style.width = `${width}px`; // before measuring, so the height is the wrapped one
    const height = p.offsetHeight;
    const left = Math.max(MARGIN, Math.min(b.left - 8, vw - width - MARGIN));
    const below = b.bottom + 6;
    const above = b.top - height - 6;
    const top = below + height > vh - MARGIN && above > MARGIN ? above : Math.max(MARGIN, Math.min(below, vh - height - MARGIN));
    setPos({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
    else setPos(null);
  }, [open, place]);

  // Another "i" opened: close this one.
  useEffect(() => {
    const onOther = (ev: Event) => {
      if ((ev as CustomEvent<string>).detail !== panelId) setOpen(false);
    };
    window.addEventListener(OPEN_EVENT, onOther);
    return () => window.removeEventListener(OPEN_EVENT, onOther);
  }, [panelId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc closes the panel only, not an edit or anything else listening on window.
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || button.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  const toggle = () => {
    const next = !open;
    if (next) window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: panelId }));
    setOpen(next);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`infob${open ? " open" : ""}${className ? ` ${className}` : ""}`}
        onClick={toggle}
        aria-label={`Ce înseamnă: ${d.title}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden style={{ display: "block" }}>
          <circle cx="8" cy="8" r="6.75" fill="#fff" stroke="currentColor" strokeWidth="1.5" />
          <rect x="7.25" y="7" width="1.5" height="4.6" fill="currentColor" />
          <circle cx="8" cy="4.8" r="1" fill="currentColor" />
        </svg>
      </button>
      {open
        ? createPortal(
            <div
              ref={panel}
              id={panelId}
              role="dialog"
              aria-label={d.title}
              className="info-panel"
              style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { top: 0, left: 0, width: panelWidth(), visibility: "hidden" }}
            >
              <div className="info-title">{d.title}</div>
              <dl>
                <dt>Ce arată</dt>
                <dd>{d.what}</dd>
                <dt>Cum se calculează</dt>
                <dd>{d.how}</dd>
                <dt>De ce e aici</dt>
                <dd>{d.why}</dd>
              </dl>
              <div className="info-code">
                <span>Codul:</span>
                {d.source.map((s) => (
                  <span key={s} className="code">
                    {s}
                  </span>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
