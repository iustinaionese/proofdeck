// Editing a claim: the words are editable, the numbers are locked chips. The DOM is built
// by hand from the text (React never re-renders inside it), and read back after every
// keystroke so the checks can run again. A new "version" rebuilds it (the mutation test).

import { useEffect, useLayoutEffect, useRef } from "react";
import { tokenMatchesFact, readNumbers } from "../../../src/shared/checks";
import type { Fact } from "../../../src/shared/contract";

interface Props {
  text: string;
  version: number;
  cited: readonly Fact[];
  onText: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

/** Text with whitespace collapsed, as it is stored. */
export function cleanText(text: string): string {
  return text.replace(/[\s ]+/g, " ").trim();
}

function buildNodes(text: string, cited: readonly Fact[]): Node[] {
  const nodes: Node[] = [];
  let pos = 0;
  for (const t of readNumbers(text)) {
    if (t.kind !== "value") continue;
    if (t.index > pos) nodes.push(document.createTextNode(text.slice(pos, t.index)));
    const raw = text.slice(t.index, t.end);
    const chip = document.createElement("span");
    chip.contentEditable = "false";
    chip.dataset.chip = raw;
    chip.textContent = raw;
    const ok = cited.some((f) => tokenMatchesFact(t, f));
    if (!ok) chip.className = "bad";
    chip.title = ok ? "Cifră calculată de cod: nu se editează" : "Cifră fără fapt calculat: V2 o blochează";
    nodes.push(chip);
    pos = t.end;
  }
  if (pos < text.length) nodes.push(document.createTextNode(text.slice(pos)));
  // A trailing empty text node keeps the caret placeable after a final chip.
  nodes.push(document.createTextNode(""));
  return nodes;
}

function readText(root: HTMLElement): string {
  let out = "";
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out += (n.nodeValue ?? "").replace(/ /g, " ");
      return;
    }
    if (!(n instanceof HTMLElement)) return;
    if (n.dataset.chip !== undefined) out += n.dataset.chip;
    else if (n.tagName === "BR") out += " ";
    else n.childNodes.forEach(walk);
  };
  root.childNodes.forEach(walk);
  return out;
}

export function ClaimEditor({ text, version, cited, onText, onSave, onCancel }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef({ onText, onSave, onCancel });
  latest.current = { onText, onSave, onCancel };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren(...buildNodes(text, cited));
    el.focus();
    const sel = window.getSelection();
    if (sel) {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    // Rebuild only for a new version; typing must not reset the caret.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const flash = (chip: Element) => {
      chip.classList.add("shake");
      window.setTimeout(() => chip.classList.remove("shake"), 360);
    };
    const onBeforeInput = (e: InputEvent) => {
      if (e.inputType === "insertParagraph" || e.inputType === "insertLineBreak") {
        e.preventDefault();
        return;
      }
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
        // Browser undo could bring back or drop chips; Esc restores the original instead.
        e.preventDefault();
        return;
      }
      for (const sr of e.getTargetRanges()) {
        if (sr.collapsed) continue;
        const r = document.createRange();
        r.setStart(sr.startContainer, sr.startOffset);
        r.setEnd(sr.endContainer, sr.endOffset);
        for (const chip of el.querySelectorAll("[data-chip]")) {
          if (r.intersectsNode(chip)) {
            e.preventDefault();
            flash(chip);
            return;
          }
        }
      }
    };
    const onDrop = (e: DragEvent) => e.preventDefault();
    el.addEventListener("beforeinput", onBeforeInput);
    el.addEventListener("drop", onDrop);
    return () => {
      el.removeEventListener("beforeinput", onBeforeInput);
      el.removeEventListener("drop", onDrop);
    };
  }, []);

  return (
    <div
      ref={ref}
      className="editor"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label="Textul afirmației; cifrele sunt blocate"
      spellCheck={false}
      onInput={(e) => latest.current.onText(cleanText(readText(e.currentTarget)))}
      onPaste={(e) => {
        e.preventDefault();
        const t = e.clipboardData.getData("text/plain").replace(/\s+/g, " ");
        document.execCommand("insertText", false, t);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          latest.current.onCancel();
        } else if (e.key === "Enter") {
          e.preventDefault();
          latest.current.onSave();
        }
      }}
    />
  );
}
