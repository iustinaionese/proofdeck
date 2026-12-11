// A stand-in for the models, for tests and for building the interface before any
// recording exists. It reads the facts table out of the prompt, the way a model would,
// and writes a narrative from templates. Runs that use it are marked canned, and are
// never presented as model output.
//
// It also writes two faulty sentences on purpose, so every check path is exercised:
// a cause with no anomaly or decomposition fact behind it (V4 asks a person), and a
// target figure that no fact backs (V2 blocks it).

import type { Narrative } from "../shared/contract.js";
import type { CallResult, Gateway, NarrativeRequest } from "./gateway.js";
import { requestKey } from "./gateway.js";
import { estimateCostUsd } from "./models.js";

interface Row {
  id: string;
  label: string;
  display: string;
}

function readFacts(user: string): Map<string, Row> {
  const out = new Map<string, Row>();
  const start = user.indexOf("FACTS (");
  if (start === -1) return out;
  for (const line of user.slice(start).split("\n").slice(1)) {
    if (!line.trim()) break;
    const [id, label, display] = line.split(" | ");
    if (id && label && display) out.set(id, { id, label, display });
  }
  return out;
}

/** "campania PMax_Catalog_Mobilier" or "Campania G1", from a campaign fact's label. */
function campaignName(label: string): string {
  const m = label.match(/, ((?:campania|Campania) .+?) \((?:Google|Meta) Ads\)/u);
  return m?.[1] ?? "campania";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dateIn = (label: string) => label.match(/din (\d{1,2} \p{L}+)/u)?.[1] ?? "";

export function cannedNarrative(user: string): Narrative {
  const f = readFacts(user);
  const d = (id: string) => f.get(id)?.display ?? "";
  const has = (id: string) => f.has(id);
  const ids = [...f.keys()];
  const summary: Narrative["executiveSummary"] = [];
  const insights: Narrative["insights"] = [];
  const recs: Narrative["recommendations"] = [];

  summary.push({ text: `Venitul total a fost ${d("kpi.revenue.cur")}, cu o variație de ${d("kpi.revenue.delta")} față de luna trecută.`, factIds: ["kpi.revenue.cur", "kpi.revenue.delta"] });

  const drop = ids.find((id) => /^anomaly\.[a-z]+-cr-drop$/.test(id));
  if (drop) {
    const dev = drop.replace(/^anomaly\.([a-z]+)-cr-drop$/, "$1");
    const on = dev === "mobile" ? "pe mobil" : dev === "desktop" ? "pe desktop" : "pe tabletă";
    const since = dateIn(f.get(drop)!.label);
    summary.push({ text: `Rata de conversie ${on} a scăzut de la ${d(`${drop}.before`)} la ${d(`${drop}.after`)} din ${since}.`, factIds: [`${drop}.before`, `${drop}.after`] });
    insights.push({
      actionTitle: `Conversia ${on} a scăzut după ${since} și pune venit în pericol`,
      text: `Din ${since}, rata de conversie ${on} a scăzut de la ${d(`${drop}.before`)} la ${d(`${drop}.after`)} (${d(drop)}). Venitul expus până la sfârșitul lunii este ${d(`${drop}.revenue-at-risk`)}.`,
      factIds: [`${drop}.before`, `${drop}.after`, drop, `${drop}.revenue-at-risk`],
      chartSeriesId: `device.cr.daily.${dev}`,
      hypothesis: `De verificat: o schimbare în procesul de plată ${on} în jurul datei de ${since}.`,
    });
    recs.push({ text: `Testați comenzile ${on} de la coș până la plată și corectați blocajele găsite.`, factIds: [drop, `${drop}.revenue-at-risk`], priority: "high" });
  }

  const window = ids.find((id) => /^window\.[^.]+\.revenue-share$/.test(id));
  if (window) {
    const w = window.replace(/\.revenue-share$/, "");
    const range = f.get(window)!.label.match(/\(([^)]+)\)/)?.[1] ?? "";
    insights.push({
      actionTitle: `Săptămâna promoției a adus ${d(window)} din venitul lunii`,
      text: `Între ${range}, venitul total a fost ${d(`${w}.revenue`)}. Venitul zilnic mediu a fost ${d(`${w}.lift`)} față de media zilnică din luna trecută.`,
      factIds: [window, `${w}.revenue`, `${w}.lift`],
      chartSeriesId: "daily.revenue",
      hypothesis: null,
    });
    // On purpose: a cause stated without an anomaly or decomposition fact (V4 asks a person).
    summary.push({ text: "Veniturile lunii au crescut datorită săptămânii de promoții.", factIds: [window] });
    const best = ids.filter((id) => id.startsWith(`${w}.rps.`)).find((id) => f.get(id)!.label.includes("cel mai mare"));
    if (best) recs.push({ text: `Repetați în decembrie mesajele canalului cu cel mai mare venit pe sesiune din promoție (${d(best)}).`, factIds: [best], priority: "medium" });
  } else if (has("kpi.ad-cost.delta")) {
    summary.push({ text: "Costul anunțurilor s-a schimbat pentru că bugetele au fost ajustate.", factIds: ["kpi.ad-cost.delta"] });
  }

  const roasDeltas = ids.filter((id) => /^campaign\.[a-z0-9]+\.roas\.delta$/.test(id)).map((id) => ({ id, v: Number(d(id).replace(/[^\d,+−-]/g, "").replace(",", ".").replace("−", "-")) }));
  const up = roasDeltas.sort((a, b) => b.v - a.v)[0];
  if (up && up.v > 40) {
    const base = up.id.replace(/\.roas\.delta$/, "");
    const name = campaignName(f.get(up.id)!.label);
    insights.push({
      actionTitle: `${cap(name)} și-a mărit puternic ROAS-ul față de luna trecută`,
      text: `ROAS-ul a crescut de la ${d(`${base}.roas.prev`)} la ${d(`${base}.roas.cur`)}, adică ${d(up.id)}.`,
      factIds: [`${base}.roas.prev`, `${base}.roas.cur`, up.id],
      chartSeriesId: "campaign.roas",
      hypothesis: "De verificat: ce s-a schimbat în feedul de produse sau în strategia de licitare.",
    });
    if (summary.length < 4) summary.push({ text: `${cap(name)} a ajuns la un ROAS de ${d(`${base}.roas.cur`)}.`, factIds: [`${base}.roas.cur`] });
    // On purpose: a target figure that no fact backs (V2 blocks it).
    const roas = d("kpi.roas.cur");
    const target = roas === "6,5x" ? "7,5x" : "6,5x";
    recs.push({ text: `Mutați buget spre ${name} și fixați o țintă de ROAS de ${target} pentru luna următoare.`, factIds: [`${base}.roas.cur`, "kpi.roas.cur"], priority: "medium" });
  }

  const losing = ids.filter((id) => /^campaign\.[a-z0-9]+\.roas\.cur$/.test(id)).find((id) => Number(d(id).replace("x", "").replace(",", ".")) < 1);
  if (losing) {
    const base = losing.replace(/\.roas\.cur$/, "");
    const name = campaignName(f.get(losing)!.label);
    insights.push({
      actionTitle: `${cap(name)} a încheiat luna sub pragul de 1x ROAS`,
      text: `${cap(name)} a avut un ROAS de ${d(losing)}, la un cost de ${d(`${base}.ad-cost.cur`)}.`,
      factIds: [losing, `${base}.ad-cost.cur`, "kpi.roas.breakeven"],
      chartSeriesId: "campaign.roas",
      hypothesis: null,
    });
    recs.push({ text: `Reduceți bugetul pentru ${name} până când ROAS-ul trece de 1x.`, factIds: [losing, "kpi.roas.breakeven"], priority: "high" });
  }

  const sessionDeltas = ids
    .filter((id) => /^channel\.[a-z-]+\.sessions\.delta$/.test(id))
    .map((id) => ({ id, v: Number(d(id).replace(/[^\d,+−-]/g, "").replace(",", ".").replace("−", "-")) }))
    .sort((a, b) => a.v - b.v);
  const fall = sessionDeltas[0];
  if (fall && fall.v < -10) {
    const channel = f.get(fall.id)!.label.match(/canal (.+?):/)?.[1] ?? "un canal";
    insights.push({
      actionTitle: `Canalul ${channel} a adus mai puține sesiuni decât luna trecută`,
      text: `Sesiunile din canalul ${channel} au avut o variație de ${d(fall.id)} față de luna trecută.`,
      factIds: [fall.id],
      chartSeriesId: "channel.sessions",
      hypothesis: `De verificat: modificări pe site sau în sursele de trafic ale canalului ${channel}.`,
    });
  }
  const rise = sessionDeltas[sessionDeltas.length - 1];
  if (rise && rise.v > 30 && insights.length < 6) {
    const channel = f.get(rise.id)!.label.match(/canal (.+?):/)?.[1] ?? "un canal";
    insights.push({ actionTitle: `Canalul ${channel} a adus mai multe sesiuni`, text: `Sesiunile din canalul ${channel} au avut o variație de ${d(rise.id)}.`, factIds: [rise.id], chartSeriesId: "channel.sessions", hypothesis: null });
  }

  if (has("anomaly.zero-key-events") && insights.length < 6) {
    const when = f.get("anomaly.zero-key-events")!.label.match(/\(([^)]+)\)/)?.[1] ?? "";
    insights.push({
      actionTitle: "Măsurarea achizițiilor s-a oprit câteva zile",
      text: `În ${when}, sesiunile au fost ${d("anomaly.zero-key-events.sessions")}, dar nu s-a înregistrat niciun eveniment cheie. Venitul neînregistrat estimat este ${d("anomaly.zero-key-events.revenue-gap")}.`,
      factIds: ["anomaly.zero-key-events", "anomaly.zero-key-events.sessions", "anomaly.zero-key-events.revenue-gap"],
      chartSeriesId: "daily.revenue",
      hypothesis: "De verificat: o modificare a etichetei de achiziție sau a site-ului în acele zile.",
    });
    recs.push({ text: "Verificați eticheta de achiziție din GA4 și adăugați o alertă pentru zilele fără evenimente cheie.", factIds: ["anomaly.zero-key-events"], priority: "high" });
  }

  const fresh = ids.find((id) => id.startsWith("anomaly.new-campaign."));
  if (fresh && insights.length < 6) {
    const code = fresh.replace("anomaly.new-campaign.", "");
    insights.push({
      actionTitle: "O campanie nouă a pornit în a doua parte a lunii",
      text: `${f.get(fresh)!.label}. Costul ei a fost ${d(`campaign.${code}.ad-cost.cur`)}, cu un ROAS de ${d(`campaign.${code}.roas.cur`)}.`,
      factIds: [fresh, `campaign.${code}.ad-cost.cur`, `campaign.${code}.roas.cur`],
      chartSeriesId: "campaign.ad-cost",
      hypothesis: null,
    });
  }

  const aov = Number(d("kpi.aov.delta").replace(/[^\d,+−-]/g, "").replace(",", ".").replace("−", "-"));
  if (has("decomp.aov-effect") && Math.abs(aov) > 10 && insights.length < 6) {
    insights.push({
      actionTitle: "Valoarea medie a comenzii s-a schimbat față de luna trecută",
      text: `Valoarea medie a comenzii a fost ${d("kpi.aov.cur")} (${d("kpi.aov.delta")}). Efectul asupra venitului total: ${d("decomp.aov-effect")}.`,
      factIds: ["kpi.aov.cur", "kpi.aov.delta", "decomp.aov-effect"],
      chartSeriesId: "decomp.revenue",
      hypothesis: "De verificat: schimbări de preț sau de mix de produse.",
    });
  }

  if (insights.length < 4 && has("decomp.sessions-effect")) {
    insights.push({
      actionTitle: "Variația venitului vine din trafic, conversie și coș",
      text: `Efectul sesiunilor a fost ${d("decomp.sessions-effect")}, al ratei de conversie ${d("decomp.cr-effect")}, iar al valorii medii a comenzii ${d("decomp.aov-effect")}.`,
      factIds: ["decomp.sessions-effect", "decomp.cr-effect", "decomp.aov-effect"],
      chartSeriesId: "decomp.revenue",
      hypothesis: null,
    });
  }
  while (insights.length < 4) {
    insights.push({ actionTitle: "Sesiunile au urmat tendința lunii trecute", text: `Sesiunile au fost ${d("kpi.sessions.cur")} (${d("kpi.sessions.delta")}).`, factIds: ["kpi.sessions.cur", "kpi.sessions.delta"], chartSeriesId: "daily.sessions", hypothesis: null });
  }
  if (recs.length < 3) recs.push({ text: "Păstrați bugetele campaniilor cu ROAS peste media contului și revedeți lunar restul.", factIds: ["kpi.roas.cur"], priority: "low" });
  if (recs.length < 3) recs.push({ text: "Stabiliți cu echipa clientului o verificare săptămânală a cifrelor din GA4.", factIds: [], priority: "low" });

  return {
    deckTitle: drop ? "Luna a adus mai multe vânzări, dar conversia pe un dispozitiv a scăzut" : "Luna a adus schimbări clare în trafic și în campanii",
    executiveSummary: summary.slice(0, 4),
    insights: insights.slice(0, 6),
    recommendations: recs.slice(0, 5),
    questionsForClient: ["Ați schimbat ceva pe site sau în procesul de plată în această lună?", "Ce promoții și bugete aveți planificate pentru luna următoare?"],
  };
}

export class CannedGateway implements Gateway {
  readonly kind = "canned" as const;

  has(): boolean {
    return true;
  }

  async call(req: NarrativeRequest): Promise<CallResult> {
    const narrative = cannedNarrative(req.prompt.user);
    const content = JSON.stringify(narrative);
    // Rough token counts (4 characters a token), so cost and latency look like a call's.
    const input = Math.round((req.prompt.system.length + req.prompt.user.length) / 4);
    const output = Math.round(content.length / 4);
    return {
      content,
      generationId: null,
      servedModel: req.model.id,
      servedBy: "canned",
      finishReason: "stop",
      inputTokens: input,
      outputTokens: output,
      reasoningTokens: 0,
      costUsd: estimateCostUsd(req.model, input, output),
      latencyMs: 2_000 + output * 12,
      key: requestKey(req),
      replayed: false,
    };
  }
}
