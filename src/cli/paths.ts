// Where everything lives, relative to the repository root (the npm scripts run there).

export const PATHS = {
  showcase: "data/showcase/demo-living",
  eval: "data/eval",
  aiCache: "data/ai-cache",
  /** Scratch output of report and eval (gitignored). */
  out: "data/out",
  webData: "web/public/data",
  webDecks: "web/public/decks",
  env: ".env",
} as const;

export const evalDir = (id: string) => `${PATHS.eval}/${id}`;
