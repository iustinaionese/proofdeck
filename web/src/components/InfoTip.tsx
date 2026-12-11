// A small "i" with a definition that opens on hover or keyboard focus. Menus and popovers
// are the only elements allowed a shadow (design.md, section 2).

import { useId } from "react";

export function InfoTip({ title, text, align = "center" }: { title: string; text: string; align?: "center" | "left" | "right" }) {
  const id = useId();
  return (
    <span className={`info info-${align}`}>
      <button type="button" className="info-btn" aria-describedby={id} aria-label={`Ce înseamnă: ${title}`}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden style={{ display: "block" }}>
          <circle cx="7" cy="7" r="6" fill="#fff" stroke="#5B6674" strokeWidth="1.5" />
          <rect x="6.25" y="6" width="1.5" height="4.2" fill="#5B6674" />
          <circle cx="7" cy="4" r="0.95" fill="#5B6674" />
        </svg>
      </button>
      <span role="tooltip" id={id} className="info-pop">
        <b>{title}.</b> {text}
      </span>
    </span>
  );
}
