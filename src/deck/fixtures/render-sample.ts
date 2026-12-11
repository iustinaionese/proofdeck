// Writes docs/samples/sample-deck.pptx from the sample fixture:
//   npx tsx src/deck/fixtures/render-sample.ts          the .pptx
//   npx tsx src/deck/fixtures/render-sample.ts --png    also docs/samples/png/slide-NN.png
// The PNG export drives the local PowerPoint through COM (Windows, local QA only): it opens
// the file without a window, closes only that presentation, and quits PowerPoint only if
// this script started it and nothing else is open.

import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Deck, Fact, Series } from "../../shared/contract.js";
import { renderDeckPptx } from "../pptx/index.js";
import { sampleDeck, sampleFacts, sampleSeries } from "./sample-deck.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const outFile = join(root, "docs", "samples", "sample-deck.pptx");
const pngDir = join(root, "docs", "samples", "png");

const EXPORT_PS1 = `param([string]$Pptx, [string]$OutDir)
$ErrorActionPreference = "Stop"
$wasRunning = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
$ppt = New-Object -ComObject PowerPoint.Application
$pres = $null
try {
  # Open(FileName, ReadOnly = msoTrue, Untitled = msoFalse, WithWindow = msoFalse)
  $pres = $ppt.Presentations.Open($Pptx, -1, 0, 0)
  for ($i = 1; $i -le $pres.Slides.Count; $i++) {
    $pres.Slides.Item($i).Export((Join-Path $OutDir ("slide-{0:D2}.png" -f $i)), "PNG", 1920, 1080)
  }
  "exported $($pres.Slides.Count) slides with PowerPoint $($ppt.Version)"
} finally {
  if ($pres) { $pres.Close() }
  if (-not $wasRunning -and $ppt.Presentations.Count -eq 0) { $ppt.Quit() }
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
}
`;

function exportPng(pptx: string, dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^slide-\d+\.png$/.test(f)) rmSync(join(dir, f));
  const script = join(tmpdir(), `proofdeck-export-${process.pid}.ps1`);
  writeFileSync(script, EXPORT_PS1, "utf8");
  try {
    const run = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Pptx", pptx, "-OutDir", dir], {
      encoding: "utf8",
    });
    if (run.status !== 0) throw new Error(`PowerPoint export failed: ${run.stderr || run.stdout}`);
    console.log(run.stdout.trim());
  } finally {
    rmSync(script, { force: true });
  }
}

Deck.parse(sampleDeck);
z.array(Series).parse(sampleSeries);
z.array(Fact).parse(sampleFacts);
await renderDeckPptx(sampleDeck, sampleSeries, sampleFacts, outFile);
console.log(`wrote ${outFile}`);
if (process.argv.includes("--png")) exportPng(outFile, pngDir);
