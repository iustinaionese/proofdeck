// npm run generate
// Writes the synthetic exports: the showcase client (Demo Living) and the 20 eval
// clients with their answer keys. Everything comes from fixed seeds, so running it
// again rewrites the same bytes.

import { generateDatasets } from "../data/generate.js";

const summary = generateDatasets();
for (const line of summary) console.log(line);
