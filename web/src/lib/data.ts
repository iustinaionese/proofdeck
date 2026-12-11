// Loads the two files the pipeline writes (web/public/data) and parses them with the
// contract's zod schemas. A file that does not match shows a plain error with the zod path.

import type { z } from "zod";
import { EvalData, RunData } from "../../../src/shared/contract";

export interface Loaded {
  run: RunData;
  evalData: EvalData;
}

export class DataError extends Error {
  constructor(
    message: string,
    readonly detail: string = "",
  ) {
    super(message);
  }
}

async function fetchParsed<T>(url: string, schema: z.ZodType<T>, name: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-cache" });
  } catch (e) {
    throw new DataError(`Fișierul ${name} nu a putut fi citit.`, String(e));
  }
  if (!res.ok) throw new DataError(`Fișierul ${name} nu a putut fi citit.`, `Serverul a răspuns ${res.status} pentru ${url}.`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new DataError(`Fișierul ${name} nu conține JSON valid.`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue && issue.path.length > 0 ? issue.path.map(String).join(".") : "(rădăcină)";
    throw new DataError(`Fișierul ${name} nu respectă contractul de date.`, issue ? `${path}: ${issue.message}` : "");
  }
  return parsed.data;
}

export async function loadData(): Promise<Loaded> {
  const [run, evalData] = await Promise.all([
    fetchParsed("./data/run.json", RunData, "run.json"),
    fetchParsed("./data/eval.json", EvalData, "eval.json"),
  ]);
  return { run, evalData };
}
