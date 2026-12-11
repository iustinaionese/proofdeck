// npm run report -- [--mode replay|live] [--refresh] [--canned]
// The showcase client (Demo Living) with both models: claims and deck specs in
// data/out/showcase, the .pptx files in web/public/decks.

import { readClient } from "../data/io.js";
import { prepareClient } from "../narrative/report.js";
import { cliOptions, describeResult, ensureRecorded, exitWith, makeGateway, renderDecks, requestsFor, runShowcase, writeJson } from "./pipeline.js";
import { PATHS } from "./paths.js";

const o = cliOptions();
const gateway = makeGateway(o);
const prep = prepareClient(readClient(PATHS.showcase));
ensureRecorded(gateway, requestsFor([prep]), "npm run report -- --mode live", o.mode);

const started = Date.now();
const s = await runShowcase(gateway, o).catch(exitWith);
writeJson(`${PATHS.out}/showcase/run.json`, s.run);
const files = await renderDecks(s);
console.log(`${s.prep.data.sheet.name}: ${s.prep.facts.facts.length} facts, ${s.prep.flagged.length} flagged field(s), ${s.prep.realNamesInPrompt} real names in the prompt`);
for (const r of s.results) console.log(`  ${describeResult(r)}`);
for (const f of files) console.log(`  wrote ${f}`);
console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s; claims and deck specs in ${PATHS.out}/showcase`);
