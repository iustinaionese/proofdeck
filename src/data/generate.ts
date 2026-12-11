// Writes every synthetic dataset to data/. Used by `npm run generate` and `npm run build:data`.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PATHS } from "../cli/paths.js";
import { writeClient } from "./io.js";
import { generateScenarios } from "./scenarios.js";
import { generateShowcase } from "./showcase.js";

export function generateDatasets(paths: { showcase: string; eval: string } = PATHS): string[] {
  const lines: string[] = [];
  const showcase = generateShowcase();
  writeClient(paths.showcase, showcase);
  lines.push(`${paths.showcase}: ${showcase.ga4.length} GA4 rows, ${showcase.ads.length} ad-spend rows`);
  const scenarios = generateScenarios();
  for (const s of scenarios) writeClient(join(paths.eval, s.data.sheet.id), s.data, s.answerKey);
  writeFileSync(
    join(paths.eval, "index.json"),
    `${JSON.stringify(
      scenarios.map((s) => ({ id: s.data.sheet.id, pseudonym: s.data.sheet.pseudonym, industry: s.data.sheet.industry, planted: s.answerKey.map((k) => k.kind) })),
      null,
      2,
    )}\n`,
  );
  const findings = scenarios.reduce((n, s) => n + s.answerKey.length, 0);
  lines.push(`${paths.eval}: ${scenarios.length} clients, ${findings} planted findings with answer keys`);
  return lines;
}
