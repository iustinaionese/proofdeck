import { describe, expect, it } from "vitest";
import { checkFigures } from "../src/shared/checks.js";
import type { Fact } from "../src/shared/contract.js";
import { dropRedundantSigns, tidyNarrative } from "../src/narrative/style.js";

describe("style pass: a sign the verb already gives", () => {
  it("goes when it agrees with the direction word", () => {
    expect(dropRedundantSigns("Rata de conversie a scăzut cu −37,5%.")).toBe("Rata de conversie a scăzut cu 37,5%.");
    expect(dropRedundantSigns("Costul anunțurilor a urcat cu +48,6% până la 178.989 RON.")).toBe("Costul anunțurilor a urcat cu 48,6% până la 178.989 RON.");
    expect(dropRedundantSigns("Canalul a crescut venitul total cu +60,6%.")).toBe("Canalul a crescut venitul total cu 60,6%.");
    expect(dropRedundantSigns("o scădere de −37,5% (−0,48 pp)")).toBe("o scădere de 37,5% (−0,48 pp)");
    expect(dropRedundantSigns("Venitul a coborât cu -5,6%.")).toBe("Venitul a coborât cu 5,6%.");
    expect(dropRedundantSigns("Scăderea de −14,9% a sesiunilor")).toBe("Scăderea de 14,9% a sesiunilor");
  });

  it("stays when it contradicts the verb, so the reviewer sees it", () => {
    expect(dropRedundantSigns("Venitul a crescut cu −5%.")).toBe("Venitul a crescut cu −5%.");
    expect(dropRedundantSigns("Sesiunile au scăzut cu +3,1%.")).toBe("Sesiunile au scăzut cu +3,1%.");
  });

  it("stays where no direction word governs it", () => {
    expect(dropRedundantSigns("Campania a costat 26.658 RON (+838,1%).")).toBe("Campania a costat 26.658 RON (+838,1%).");
    expect(dropRedundantSigns("PMax a coborât la 3,3x (−12,6%).")).toBe("PMax a coborât la 3,3x (−12,6%).");
    expect(dropRedundantSigns("ROAS-ul a scăzut de la 3,0x la 1,6x.")).toBe("ROAS-ul a scăzut de la 3,0x la 1,6x.");
    expect(dropRedundantSigns("Variația totală este de +487.052 RON.")).toBe("Variația totală este de +487.052 RON.");
  });

  it("leaves the text V2 still accepts against the signed fact", () => {
    const fact: Fact = {
      id: "anomaly.mobile-cr-drop",
      label: "Scăderea ratei de conversie pe mobil",
      value: -37.5,
      unit: "percent",
      display: "−37,5%",
      group: "anomaly",
      period: "window",
      formula: "(după − înainte) ÷ înainte",
      source: "export GA4; filtru: dispozitiv = mobil",
      rows: 10,
      seriesId: null,
    };
    const tidy = dropRedundantSigns("Rata de conversie pe mobil a scăzut cu −37,5%.");
    expect(checkFigures(tidy, [fact], [fact]).check.status).toBe("pass");
  });

  it("touches every sentence of a narrative, and nothing else", () => {
    const n = tidyNarrative({
      deckTitle: "Venitul a crescut cu +32,2%",
      executiveSummary: [{ text: "Costul a urcat cu +48,6%.", factIds: ["a"] }],
      insights: [{ actionTitle: "Mobilul a scăzut cu −37,5%", text: "Sesiunile au scăzut cu −14,9%.", factIds: ["b"], chartSeriesId: null, hypothesis: null }],
      recommendations: [{ text: "Reduceți bugetul; ROAS-ul a scăzut cu −46,0%.", factIds: ["c"], priority: "high" }],
      questionsForClient: ["Ce s-a schimbat?"],
    });
    expect(n.deckTitle).toBe("Venitul a crescut cu 32,2%");
    expect(n.executiveSummary[0]).toEqual({ text: "Costul a urcat cu 48,6%.", factIds: ["a"] });
    expect(n.insights[0]?.actionTitle).toBe("Mobilul a scăzut cu 37,5%");
    expect(n.insights[0]?.hypothesis).toBeNull();
    expect(n.recommendations[0]?.priority).toBe("high");
    expect(n.questionsForClient).toEqual(["Ce s-a schimbat?"]);
  });
});
