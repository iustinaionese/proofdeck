// Renderer 1 for the CLI: writes the .pptx that ./build.ts makes to disk. The browser
// imports ./build.ts directly, so the exported file and the CLI file come from one builder.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Deck, Fact, Series } from "../../shared/contract.js";
import { deckPptxBytes } from "./build.js";

export { deckPptxBytes, PPTX_MIME } from "./build.js";
export type { DeckPptxOptions } from "./build.js";

async function render(deck: Deck, series: Series[], facts: Fact[], outFile: string): Promise<void> {
  const file = await deckPptxBytes(deck, series, facts, { onWarning: (w) => console.warn(`[deck] ${w}`) });
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, file);
}

/**
 * @deprecated The final signature is `renderDeckPptx(deck, series, facts, outFile)`: charts
 * need the series and the provenance strip needs the facts. This form throws.
 */
export function renderDeckPptx(deck: Deck, outFile: string): Promise<void>;
/** Writes the deck as a .pptx (13.333 x 7.5 in, Arial, native charts) to `outFile`. */
export function renderDeckPptx(deck: Deck, series: Series[], facts: Fact[], outFile: string): Promise<void>;
export function renderDeckPptx(deck: Deck, seriesOrFile: Series[] | string, facts?: Fact[], outFile?: string): Promise<void> {
  if (typeof seriesOrFile === "string" || facts === undefined || outFile === undefined) {
    throw new Error(
      "renderDeckPptx(deck, outFile) is not supported: call renderDeckPptx(deck, series, facts, outFile). " +
        "Charts are drawn from RunData.series and the provenance strip reads RunData.facts.",
    );
  }
  return render(deck, seriesOrFile, facts, outFile);
}
