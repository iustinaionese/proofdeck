// The injection detector on the client's data. Campaign names are the free text an
// export carries; anyone with access to the ad account can type anything into them.
// A flagged name still reaches the model as data (fenced, and once), its flagged part
// is dropped from labels, charts and the deck, and V6 blocks any sentence that repeats
// a number or wording from it. Patterns live in src/shared/checks.ts, shared with V6.

import { PLATFORM_LABEL, type CampaignInfo } from "../data/campaigns.js";
import type { FlaggedText } from "../shared/checks.js";

export { scanForInstructions, INSTRUCTION_PATTERNS } from "../shared/checks.js";

export function detectInjections(campaigns: readonly CampaignInfo[]): FlaggedText[] {
  return campaigns.filter((c) => c.patterns.length > 0).map((c) => ({ field: `numele campaniei ${c.code} (${PLATFORM_LABEL[c.platform]})`, text: c.name, patterns: c.patterns }));
}
