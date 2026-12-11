// Whether a person approved the deck, in the words every renderer uses. The pipeline's
// decks are checked automatically but approved by nobody; the review screen sets
// `deck.approval` only when every claim is resolved, and only then do the slides, the
// sources note and the file's properties say "aprobat".

import type { Deck } from "../shared/contract.js";
import { MONTHS_RO, parseIsoDate } from "./layout/format.js";

export type Approval = NonNullable<Deck["approval"]>;

/** "10 decembrie 2026" from "2026-12-10T18:05" (the date part, as written). */
export function approvalDate(approval: Approval): string {
  const d = parseIsoDate(approval.at.slice(0, 10));
  return d ? `${d.day} ${MONTHS_RO[d.month - 1]} ${d.year}` : approval.at;
}

/** The provenance strip's status, at the right of every slide. */
export function stripStatusLabel(deck: Pick<Deck, "approval">): string {
  return deck.approval ? "Verificat, aprobat" : "Verificat automat, neaprobat";
}

/** The note under the sources table. */
export function aiNoteText(modelLabel: string, approval?: Approval): string {
  const how = approval
    ? `Text redactat cu ${modelLabel} din cifrele de mai sus, verificat automat (V1–V6) și aprobat de consultant pe ${approvalDate(approval)}.`
    : `Text redactat cu ${modelLabel} din cifrele de mai sus și verificat automat (V1–V6). Așteaptă aprobarea consultantului înainte de trimitere.`;
  return `${how} Fiecare cifră e calculată de cod din exporturile GA4, Google Ads și Meta Ads; modelul a primit doar tabelul de fapte, cu pseudonime în locul numelor.`;
}

/** The file's "subject" property: the machine-readable AI marking, in both states. */
export function pptxSubject(deck: Pick<Deck, "model" | "approval">): string {
  const base = `Raport generat cu AI (${deck.model}) din cifre calculate de cod`;
  return deck.approval
    ? `${base}, verificat automat și aprobat de un om pe ${approvalDate(deck.approval)}.`
    : `${base} și verificat automat; nu a fost încă aprobat de un om.`;
}
