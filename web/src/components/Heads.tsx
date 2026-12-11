// Headings that carry their own explanation: the title, the "i" and the line or two from
// SECTION_DEFINITIONS (src/shared/definitions.ts). PageHead is for the scrolling pages,
// PageBand for the two workbench pages, PanelHead for panels and tables, ColHead for the
// columns of Verificare and the rail of Prezentare.

import type { ReactNode } from "react";
import { SECTION_DEFINITIONS, type SectionId } from "../../../src/shared/definitions";
import { InfoButton } from "./Info";

export function PageHead({ id, title, className = "" }: { id: SectionId; title: ReactNode; className?: string }) {
  const d = SECTION_DEFINITIONS[id];
  return (
    <header className={`pagehead ${className}`.trim()}>
      <div className="title-row">
        <h1 className="h-title">{title}</h1>
        <InfoButton id={id} />
      </div>
      {d.lede && <p className="lede">{d.lede}</p>}
    </header>
  );
}

export function PageBand({ id, title }: { id: SectionId; title: ReactNode }) {
  const d = SECTION_DEFINITIONS[id];
  return (
    <header className="pageband">
      <h1 className="h-band">{title}</h1>
      <InfoButton id={id} />
      {d.lede && <p className="band-lede">{d.lede}</p>}
    </header>
  );
}

export function PanelHead({ id, headingId, children, extra }: { id: SectionId; headingId: string; children: ReactNode; extra?: ReactNode }) {
  const d = SECTION_DEFINITIONS[id];
  return (
    <div className="panel-hd">
      <div className="hd-row">
        <h2 id={headingId}>{children}</h2>
        <InfoButton id={id} />
        {extra}
      </div>
      {d.lede && <p className="panel-sub">{d.lede}</p>}
    </div>
  );
}

/** The label row of a column: the label (any content), the "i", then the line under it. */
export function ColHead({ id, label, children }: { id: SectionId; label: ReactNode; children?: ReactNode }) {
  const d = SECTION_DEFINITIONS[id];
  return (
    <div className="col-head">
      <div className="hd-row">
        {label}
        <InfoButton id={id} />
      </div>
      {d.lede && <p className="col-sub">{d.lede}</p>}
      {children}
    </div>
  );
}
