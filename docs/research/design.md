# ProofDeck: design direction

**Verdict (10.12.2026): build "Linia", a wayfinding system.** Every number travels a visible route from source rows to slide. Charts and slides borrow newsroom grammar: action titles, one highlighted series, a source line.

## 1. Three directions

**A. Linia, wayfinding (recommended).** Ink on white, signal colours, a heavy line with stations. The pipeline is a line, provenance a route, each status a station shape that survives grayscale, colour blindness and video-call compression.
- MTA subway map, 2025: https://www.dezeen.com/2025/04/04/new-york-city-new-subway-map-mta/
- SBB Lyne Pearl-Chain: https://digital.sbb.ch/en/design-system/lyne/components/pearl-chain/
- Atkinson Hyperlegible Next and Mono, 2025: https://www.brailleinstitute.org/freefont/

**B. Redacția, newsroom data desk.** Takeaway titles, annotated charts, source lines. Strong for decks, but it drifts toward the rejected "paper" look and gives the pipeline no natural form.
- Pew, favourite charts of 2025: https://www.pewresearch.org/short-reads/2025/12/15/our-favorite-data-visualizations-of-2025/
- McKinsey, 2026 year in charts: https://www.mckinsey.com/featured-insights/year-in-review/year-in-charts
- Datawrapper, Data Vis Dispatch 30.12.2025: https://www.datawrapper.de/blog/data-vis-dispatch-december-30-2025

**C. Instrument, calibrated device.** Grey housing, monospace readouts, tick scales, LED status. It reads as a gadget, and monospace everywhere hurts Romanian prose.
- Teenage Engineering, 2025: https://teenage.engineering/now/2025
- Nothing Phone (3) Glyph Matrix, 2025: https://www.dezeen.com/2025/07/01/nothing-phone-3-smartphone-headphone-1/
- Vercel Geist: https://vercel.com/geist/introduction

**Why A:** the differentiator, a verified pipeline with provenance, becomes the identity. No AI tropes, no workpaper (cream, serif, stamps), and it is built from SVG lines and circles.

## 2. Tokens

**Colour is evidence:** chrome is ink and grey; colour appears only for status or data.

| Token | Hex | Use (contrast) |
|---|---|---|
| ink | #0F1419 | text, buttons, the line (18.5:1) |
| ink-2 | #3A4350 | secondary text (10:1) |
| ink-3 | #5B6674 | labels (≥4.8:1 on every surface) |
| control | #7D8794 | borders, axes (3.3:1) |
| rule | #D7DCE2 | hairlines |
| canvas / surface / sunk | #F2F4F6 / #FFFFFF / #E7EBEF | ground / panels / hover |
| verified | #1B4FD1; text #163FA6 on #E7EEFD | 6.8:1; 7.9:1 |
| to check | band #FFD94D; text #7A5100 on #FFF3C4; ring #9A6A00 | 6.3:1; 4.7:1 |
| blocked | #C8331E; text #A3220F on #FDE8E4 | 5.3:1; 6.4:1 |
| data | focus #008E99; context #C5CCD4, always direct-labelled | 3.9:1 |

Blue reads as a verification badge, yellow as a highlighter, red as a stop. Shape and word always come with the colour: **Verificat**, a filled disc with a check; **De verificat**, a hollow ring plus a highlighter band on the phrase; **Blocat**, a square with a bar. The shapes are mandatory: ochre and red collapse for deuteranopes (ΔE 0.6).

**Type.**
- UI: Atkinson Hyperlegible Next, `@fontsource/atkinson-hyperlegible-next`. Numbers: Atkinson Hyperlegible Mono, `@fontsource/atkinson-hyperlegible-mono` (fixed pitch, slashed zero).
- Load 400/600/700; each file includes latin-ext, so ș, ț and ă render correctly.
- Every number computed by code is set in Mono; other figures use Next with `tabular-nums`.
- The subsets lack → ✓ ● ○ ■ ▲ ▼: draw them as SVG. Negatives use "−" (U+2212), not Intl's hyphen.
- Scale (px): 40/44 hero · 28/34 title · 20/28 section · 18/28 claim · 16/24 body, the floor for screen share · 14/20 tables · 12/16 labels.

**Space, shape, motion.**
- 4px base; 12 columns, 24px gutters, 32px margins. Radius 2px on controls, 0 on panels; stations are circles.
- 1px hairlines, no shadows; only menus get 0 8px 24px rgba(15,20,25,.12).
- Icons: text first. Status, stations and the few utility icons are inline SVG (16px, 1.5px stroke); no icon library, never sparkles, wands or robots.
- Motion: 120–180ms ease-out. The signature is the line filling segment by segment (240ms). LLM text appears as whole sentences. Respect reduced motion.
- Copy names the mechanism ("Gemini a scris 18 afirmații"), never "magie".

## 3. Layouts at 1440px

A 56px top bar: wordmark, client and month, "Exportă .pptx" (disabled, with its reason, while anything is unverified). The pipeline strip below is the navigation; no sidebar.

**Run overview.** Date, Calcule, AI, Verificări, Om, Prezentare: six stations ~220px apart on a 4px ink line; unreached segments 2px dashed. Done: 20px ink disc; current: 28px ring with a halo; pending: hollow. Under each: name, a Mono 28 count with its unit ("126 cifre"; Verificări shows 15/2/1 by glyph) and duration. A blocked claim drops a red spur from Verificări, ending in a bar with its reason. Below: "De rezolvat" (8 columns) and run facts (4): model, Vertex region, cost, pseudonyms, injection neutralised.

**Claim review.**
- 360px list: glyph, claim, slide; J/K moves.
- 600px sentence at 18/28. Each number is a Mono chip with a 2px underline; an unproven cause carries the highlighter and the check's reason. Below: checks, then Aprobă (A), Editează (E), Respinge (R).
- 416px "Traseul cifrei", a vertical route: Cifra (value, definition), Calcul (formula with operands, ID), Rânduri sursă (Mono table, used cells shaded, file and rows).
- Editing locks the chips: the consultant rephrases but never types a number.

**Slide preview.** 168px thumbnails with each slide's worst status; a 960×540 canvas rendered in Arial from the deck spec (preview equals export); a 280px rail of claims and fact IDs. "Arată proveniența" pins fact IDs on every number.

**Eval scorecard.** Two equal columns headed by model and region, each with a Mono headline ("19/20 rapoarte corecte"). One table: metric, A value with in-cell bar, B value with bar, difference. Position identifies the model, so both bars are teal, never vendor colours; the better value is bold, marked "mai bun".

**Adoption KPIs.** Three hairline-split cells: label, Mono 32 value, delta against the manual baseline, and a 120×28 teal sparkline with a dashed baseline. Below, a trace per report: time, human edits.

## 4. Deck (16:9)

**Fonts.** The deck must open on Microsoft 365 and on Google Workspace, so the .pptx uses Arial only: it is in Microsoft's cloud-font list and is Google Docs' default. Calibri, Cambria and Consolas are listed by Microsoft and were added to Google Docs in 2010, but read as stock Office. Atkinson is on Google Fonts but not Microsoft's list, so PowerPoint would substitute it. Safe pair: Arial Bold for titles and figures, Arial Regular for text. Its digits are tabular by default and it has ș and ț (checked in arial.ttf). Draw status dots as native shapes.

**Slides.** 13.33×7.5in, 0.6in margins; titles 28pt bold, two lines at most; body ≥14pt; KPI figures 40pt.
- Title: client, month, consultant; the station line is the only graphic.
- Executive summary: three numbered takeaways, fact in bold, plus three KPIs.
- KPI tiles: 4–6 hairline-split cells; deltas as ▲/▼ with a sign, in ink: direction is not a verdict.
- Charts: action title, chart over 8 of 12 columns with annotations in the other 4, teal focus, grey rest, direct labels.
- Insights: the title states the claim; unproven causes read "coincide cu", never "datorită".
- Recommendations: action, expected effect, fact IDs, owner.
- Next steps: a station line of dates and owners.
- Appendix "Surse și metodă": fact ID, formula, file, rows.

**Premium provenance.** No superscripts or footnote blocks. Every slide ends in one strip: a hairline, then Arial 9pt ink-3. Left, the source in plain words ("Export GA4, 1–30 nov. 2026, 2.418 rânduri"); middle, the fact IDs (F3, F7); right, a blue disc and "Verificat, aprobat". Full detail lives in the appendix.
