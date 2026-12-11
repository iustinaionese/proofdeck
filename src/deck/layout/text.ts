// Text measurement for layout decisions, with Arial's advance widths (Arial shares
// Helvetica's metrics; units per 1000 em). Estimates run slightly wide on purpose, so a
// line PowerPoint or the browser fits is never one the layout thought would not.

import type { Run } from "./elements.js";

// Advance widths for U+0020..U+007E.
// prettier-ignore
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // space ! " # $ % & ' ( ) * + , - . /
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, // 0-9 : ; < = > ?
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, // @ A-O
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, // P-Z [ \ ] ^ _
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, // ` a-o
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, // p-z { | } ~
];
// prettier-ignore
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

/** Characters outside ASCII that slides use: [regular, bold]. */
const EXTRA: Record<string, readonly [number, number]> = {
  "\u00a0": [278, 278], // no-break space
  "–": [556, 556], // en dash
  "—": [1000, 1000],
  "−": [584, 584], // minus
  "·": [278, 278], // middle dot
  "„": [333, 500], // „
  "”": [333, 500], // ”
  "“": [333, 500], // “
  "’": [222, 278],
  "‘": [222, 278],
  "…": [1000, 1000],
  "×": [584, 584], // ×
  "÷": [584, 584],
  "→": [1000, 1000], // →
  "▲": [990, 990], // ▲
  "▼": [990, 990], // ▼
  "€": [556, 556],
  "°": [400, 400],
  "î": [278, 278], // î is a dotless i with a circumflex
  "Î": [278, 278],
};

// Measured against PowerPoint 16 exports: these metrics run 0–0.5% wide already.
const SAFETY = 1.003;

function charWidth(ch: string, bold: boolean): number {
  const code = ch.codePointAt(0) ?? 32;
  if (code >= 32 && code <= 126) return (bold ? BOLD : REGULAR)[code - 32] ?? 556;
  const extra = EXTRA[ch];
  if (extra) return bold ? extra[1] : extra[0];
  // Romanian and other accented letters take their base letter's width (ș → s, ț → t, ă → a).
  const base = ch.normalize("NFD").charAt(0);
  if (base !== ch) {
    const b = base.codePointAt(0) ?? 0;
    if (b >= 32 && b <= 126) return (bold ? BOLD : REGULAR)[b - 32] ?? 556;
  }
  return bold ? 640 : 600;
}

/** Width of a string in inches at `size` pt. */
export function textWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const ch of text) units += charWidth(ch, bold);
  return ((units / 1000) * size * SAFETY) / 72;
}

interface Piece {
  text: string;
  width: number;
}

function measurePieces(text: string, size: number, bold: boolean): Piece[] {
  // Keep each word with the spaces after it, so wrapping happens where a space is.
  const pieces = text.match(/\S+\s*|\s+/g) ?? [];
  return pieces.map((p) => ({ text: p, width: textWidth(p, size, bold) }));
}

/** Greedy word wrap, as PowerPoint and the browser do; a word wider than the box breaks by letter. */
export function wrap(text: string, size: number, width: number, bold = false): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    let lineWidth = 0;
    for (const piece of measurePieces(paragraph, size, bold)) {
      const trimmedWidth = textWidth(piece.text.trimEnd(), size, bold);
      if (line && lineWidth + trimmedWidth > width) {
        lines.push(line.trimEnd());
        line = "";
        lineWidth = 0;
      }
      if (!line && trimmedWidth > width) {
        // A single word wider than the box: PowerPoint breaks it by letter.
        let chunk = "";
        for (const ch of piece.text) {
          if (chunk && textWidth(chunk + ch, size, bold) > width) {
            lines.push(chunk);
            chunk = "";
          }
          chunk += ch;
        }
        line = chunk;
        lineWidth = textWidth(chunk, size, bold);
        continue;
      }
      line += piece.text;
      lineWidth += piece.width;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** Lines a set of runs takes when wrapped together; bold runs are measured bold. */
export function runLines(runs: readonly Run[], size: number, width: number, bold = false): number {
  // Measure word by word across runs, each character with its own run's weight and size.
  const words: { width: number; spaceAfter: number }[] = [];
  let current = { width: 0, spaceAfter: 0 };
  let inSpace = false;
  for (const run of runs) {
    const runSize = run.size ?? size;
    const runBold = run.bold ?? bold;
    for (const ch of run.text) {
      if (ch === " ") {
        // A no-break space is part of the word; only a plain space is a break point.
        current.spaceAfter += textWidth(ch, runSize, runBold);
        inSpace = true;
        continue;
      }
      if (inSpace) {
        words.push(current);
        current = { width: 0, spaceAfter: 0 };
        inSpace = false;
      }
      current.width += textWidth(ch, runSize, runBold);
    }
  }
  if (current.width > 0 || current.spaceAfter > 0) words.push(current);
  if (words.length === 0) return 1;
  let lines = 1;
  let lineWidth = 0;
  for (const word of words) {
    if (lineWidth > 0 && lineWidth + word.width > width) {
      lines++;
      lineWidth = 0;
    }
    if (lineWidth === 0 && word.width > width) lines += Math.floor(word.width / width);
    lineWidth += word.width + word.spaceAfter;
  }
  return lines;
}

/** Shortens a single-line text to fit `width`, ending in "…". */
export function ellipsize(text: string, size: number, width: number, bold = false): string {
  if (textWidth(text, size, bold) <= width) return text;
  let cut = text;
  while (cut.length > 1 && textWidth(`${cut}…`, size, bold) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}
