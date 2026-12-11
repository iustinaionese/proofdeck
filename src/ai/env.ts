// The model key, read by our own .env parser.
//
// A value in the project's .env wins over a variable inherited from the shell, so a
// stale OPENROUTER_API_KEY left in the environment cannot shadow it (Node's own
// loader would keep the inherited one). The key is never printed; describeKey()
// says only where it came from.

import { existsSync, readFileSync } from "node:fs";

const KEY_NAME = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

/** KEY=VALUE lines; "export " prefixes, quotes, inline comments, CRLF and a BOM are handled. */
export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const body = line.startsWith("export ") ? line.slice(7).trimStart() : line;
    const eq = body.indexOf("=");
    if (eq <= 0) continue;
    const key = body.slice(0, eq).trim();
    if (!KEY_NAME.test(key)) continue;
    let value = body.slice(eq + 1).trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.lastIndexOf(quote) > 0) {
      value = value.slice(1, value.lastIndexOf(quote));
      if (quote === '"') value = value.replace(/\\n/g, "\n").replace(/\\"/g, '"');
    } else {
      // An unquoted value ends at " #": the rest is a comment.
      const hash = value.search(/\s#/);
      if (hash !== -1) value = value.slice(0, hash).trimEnd();
    }
    out[key] = value;
  }
  return out;
}

export function readDotEnv(path: string): Record<string, string> {
  return existsSync(path) ? parseDotEnv(readFileSync(path, "utf8")) : {};
}

export interface ApiKey {
  value: string;
  variable: string;
  origin: ".env" | "environment";
}

export const KEY_VARIABLE = "OPENROUTER_API_KEY";

/** The OpenRouter key: the project's .env first, the inherited environment second. */
export function openRouterKey(envPath: string, inherited: Record<string, string | undefined> = process.env): ApiKey | null {
  const fromFile = readDotEnv(envPath)[KEY_VARIABLE]?.trim();
  if (fromFile) return { value: fromFile, variable: KEY_VARIABLE, origin: ".env" };
  const fromShell = inherited[KEY_VARIABLE]?.trim();
  if (fromShell) return { value: fromShell, variable: KEY_VARIABLE, origin: "environment" };
  return null;
}

/** One line for logs. Never the key, nor any part of it. */
export function describeKey(k: ApiKey | null): string {
  if (!k) return `no ${KEY_VARIABLE} in .env or in the environment`;
  const warn = k.origin === "environment" ? " (the shell's value; a key in .env would win over it)" : "";
  return `${k.variable} from ${k.origin === ".env" ? ".env" : "the shell environment"}${warn}`;
}
