// npm run eval -- [--mode replay|live] [--refresh] [--canned]
// 20 synthetic clients x 2 models against the planted answer keys. Writes the EvalData
// to data/out/eval/eval.json; npm run build:data publishes it for the web app.
// Exits with 1 when a number absent from the facts reached "verified", or when the
// mutation test lets an altered number through.

import { MODELS } from "../ai/models.js";
import { buildEvalData, runCases } from "../eval/evaluate.js";
import { prepareClient } from "../narrative/report.js";
import { EvalData } from "../shared/contract.js";
import { cliOptions, ensureRecorded, exitWith, isFatal, loadEvalCases, makeGateway, requestsFor, writeJson } from "./pipeline.js";
import { PATHS } from "./paths.js";

const o = cliOptions();
const gateway = makeGateway(o);
const cases = loadEvalCases();
ensureRecorded(gateway, requestsFor(cases.map((c) => prepareClient(c.data))), "npm run eval -- --mode live", o.mode);

const runs = await runCases(cases, MODELS, gateway, { log: (l) => console.log(`  ${l}`), isFatal }).catch(exitWith);
const data = EvalData.parse(buildEvalData(runs, MODELS, new Date().toISOString(), o.canned));
writeJson(`${PATHS.out}/eval/eval.json`, data);
for (const r of runs) writeJson(`${PATHS.out}/eval/${r.prep.data.sheet.id}.json`, { answerKey: r.answerKey, results: r.results.map((x) => ({ model: x.model.id, narrative: x.narrative, claims: x.claims })) });

console.log("");
for (const m of data.models) {
  console.log(
    `${m.label}: ${m.plantedFound}/${m.plantedTotal} planted findings found, ${m.claims} claims (${m.verified} verified, ${m.toCheck} to check, ${m.blocked} blocked), ` +
      `${m.inventedNumbersPassed} invented numbers passed, $${m.costPerReportUsd.toFixed(4)} per report, p50 ${(m.p50LatencyMs / 1000).toFixed(1)} s`,
  );
}
console.log(`mutation test: ${data.mutationTest.caught} of ${data.mutationTest.altered} altered claims caught by V2`);
const invented = data.models.reduce((n, m) => n + m.inventedNumbersPassed, 0);
if (invented > 0 || data.mutationTest.caught < data.mutationTest.altered) {
  console.error("FAIL: a number that no fact backs got through");
  process.exit(1);
}
