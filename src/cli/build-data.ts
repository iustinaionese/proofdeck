// npm run build:data -- [--mode replay|live] [--refresh] [--canned]
// Everything the web app reads: regenerates the synthetic data (same seeds, same bytes),
// runs the showcase and the eval, validates both files against the contract, and writes
// web/public/data/run.json, web/public/data/eval.json and the two .pptx decks.

import { generateDatasets } from "../data/generate.js";
import { readClient } from "../data/io.js";
import { MODELS } from "../ai/models.js";
import { buildEvalData, runCases } from "../eval/evaluate.js";
import { prepareClient } from "../narrative/report.js";
import { EvalData, RunData } from "../shared/contract.js";
import { cliOptions, describeResult, ensureRecorded, exitWith, isFatal, loadEvalCases, makeGateway, renderDecks, requestsFor, runShowcase, writeJson } from "./pipeline.js";
import { PATHS } from "./paths.js";

const o = cliOptions();
for (const line of generateDatasets()) console.log(line);
const gateway = makeGateway(o);
const cases = loadEvalCases();
const showcase = prepareClient(readClient(PATHS.showcase));
ensureRecorded(gateway, requestsFor([showcase, ...cases.map((c) => prepareClient(c.data))]), "npm run build:data -- --mode live", o.mode);

const started = Date.now();
const s = await runShowcase(gateway, o).catch(exitWith);
for (const r of s.results) console.log(`  showcase, ${describeResult(r)}`);
const runs = await runCases(cases, MODELS, gateway, { isFatal, log: o.mode === "live" ? (l) => console.log(`  ${l}`) : undefined }).catch(exitWith);
const evalData = buildEvalData(runs, MODELS, new Date().toISOString(), o.canned);

// The contract is the only thing the web app trusts: validate before writing.
const run = RunData.parse(s.run);
const ev = EvalData.parse(evalData);
writeJson(`${PATHS.webData}/run.json`, run, true);
writeJson(`${PATHS.webData}/eval.json`, ev, true);
const files = await renderDecks(s);

for (const m of ev.models) console.log(`  eval, ${m.label}: ${m.plantedFound}/${m.plantedTotal} found, ${m.inventedNumbersPassed} invented numbers passed, $${m.costPerReportUsd.toFixed(4)} per report`);
console.log(`  mutation test: ${ev.mutationTest.caught}/${ev.mutationTest.altered} caught`);
console.log(`wrote ${PATHS.webData}/run.json, ${PATHS.webData}/eval.json, ${files.join(", ")} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
if (o.canned) console.warn("NOTE: canned answers. Record the models with: npm run build:data -- --mode live");
