// Short Romanian definitions for the "i" marks in the web app: the GA4 terms the report
// uses, the six checks, and every page, panel and table (SECTION_DEFINITIONS, below).
// The formulas match how src/facts computes each figure.

import type { CheckId } from "./checks.js";

export interface Definition {
  term: string;
  text: string;
  /** How a label or sentence names it; matched case-insensitively on word edges. */
  match: RegExp;
}

const w = (body: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`, "iu");

export const TERM_DEFINITIONS: Definition[] = [
  {
    term: "Rata de conversie (CR)",
    text: "Evenimente cheie ÷ sesiuni × 100: ce parte din sesiuni s-a încheiat cu o achiziție. În GA4: rata de evenimente cheie din sesiune.",
    match: w("rat(?:a|ei) de conversie|rat(?:a|ei) de evenimente cheie|CR"),
  },
  {
    term: "ROAS",
    text: "Venitul din campanii ÷ costul anunțurilor. 4,0x înseamnă 4 RON venit pentru fiecare RON cheltuit pe anunțuri; sub 1x, campania a costat mai mult decât a adus.",
    match: w("ROAS(?:-ul)?"),
  },
  {
    term: "Valoarea medie a comenzii (AOV)",
    text: "Venitul total ÷ evenimentele cheie (achiziții): cât a cheltuit, în medie, un client pe o comandă.",
    match: w("valo(?:area|rii) medii? a comenzii|AOV"),
  },
  {
    term: "Cost per achiziție (CPA)",
    text: "Costul anunțurilor ÷ evenimentele cheie din campanii: cât a costat, în anunțuri, o achiziție.",
    match: w("cost per achiziție|CPA"),
  },
  {
    term: "Sesiuni",
    text: "Vizitele pe site, așa cum le numără GA4. Sesiunile cu interacțiune sunt cele în care vizitatorul a făcut mai mult decât să deschidă o pagină.",
    match: w("sesiuni(?:le|lor)?|sesiune"),
  },
  {
    term: "Evenimente cheie",
    text: "Acțiunile pe care magazinul le-a marcat ca importante în GA4; în acest raport, achizițiile.",
    match: w("evenimente(?:le|lor)? cheie|eveniment(?:ul)? cheie"),
  },
];

export const CHECK_DEFINITIONS: Record<CheckId, string> = {
  V1: "Răspunsul modelului are forma cerută: câmpurile stabilite, fără text liber în afara lor. Altfel nimic din răspuns nu ajunge în revizuire.",
  V2: "Fiecare cifră din text corespunde unui fapt citat, la precizia afișată („12,4%” pentru 12,43). Sunt permise fără fapt datele calendaristice, anii și numerele mici din cuvinte („3 campanii”). O cifră fără fapt blochează afirmația.",
  V3: "Fiecare fapt citat de afirmație există în calculele rulării.",
  V4: "Cuvintele de cauză („din cauza”, „datorită”, „a dus la”…) cer un fapt de descompunere sau de anomalie citat, iar cauza trebuie să fie o mărime din date (sesiuni, conversie, valoarea comenzii, cost…) sau să poarte cifra unui fapt citat. „Din cauza unei probleme la plată” nu trece: datele arată când a scăzut conversia, nu de ce. Altfel confirmă un om; „coincide cu” nu afirmă o cauză.",
  V5: "Promptul trimis modelului nu conține niciun nume real din lista de pseudonime. Dacă ar conține, toată rularea e blocată.",
  V6: "Afirmația nu repetă cifre sau formulări din câmpurile de date marcate ca instrucțiuni (de exemplu, un nume de campanie care dă ordine modelului).",
};

/** The term definitions a text mentions, in the order of the list. */
export function definitionsIn(text: string): Definition[] {
  return TERM_DEFINITIONS.filter((d) => d.match.test(text));
}

// ---------------------------------------------------------------------------
// Pages, panels and tables: the "i" panel (what it shows, how it is calculated, why it
// is there) and the line or two under each heading. tests/definitions.test.ts checks
// that every "i" in web/src has an entry, every entry is used and every path exists.
// Counts that can change (clients, findings, costs) stay out of these texts: the
// pages show them from the data.
// ---------------------------------------------------------------------------

export interface SectionDefinition {
  /** The panel's heading. */
  title: string;
  /** The line or two shown under the page or table heading. */
  lede?: string;
  /** What it shows. */
  what: string;
  /** How it is calculated. */
  how: string;
  /** Why it is here. */
  why: string;
  /** Repository paths where it is computed or drawn. */
  source: string[];
}

const SECTIONS = {
  // ---------------------------------------------------------------- Flux
  "flux.page": {
    title: "Fluxul raportului",
    lede: "Drumul raportului lunar, de la exportul clientului la prezentare, în șase stații. Dedesubt: ce mai e de rezolvat, siguranța datelor și detaliile rulării.",
    what: "Linia cu cele șase stații ale raportului: datele, calculele, textul scris de AI, verificările, decizia omului și prezentarea. Sub ea stau afirmațiile încă nerezolvate, textul suspect găsit în date, brief-ul, rularea modelului și pseudonimele.",
    how: "Fiecare stație își ia cifra din rularea înregistrată: rândurile exportului, faptele calculate de cod, afirmațiile modelului, rezultatele V1–V6 și slide-urile. Stațiile Om și Prezentare se schimbă pe măsură ce rezolvi afirmațiile în Verificare. La trecerea mouse-ului, o stație arată detaliile ei pentru modelul ales sus, iar un clic deschide pagina ei.",
    why: "Arată dintr-o privire unde e raportul și ce parte face codul, ce parte AI-ul și ce parte omul.",
    source: ["web/src/components/Strip.tsx", "src/narrative/run.ts"],
  },
  "flux.todo": {
    title: "De rezolvat",
    lede: "Afirmațiile pe care verificările nu le-au putut trece singure și pe care nu le-ai rezolvat încă.",
    what: "Fiecare afirmație nerezolvată a modelului ales sus, marcată „De verificat” sau „Blocat”, cu verificarea care a oprit-o și motivul ei.",
    how: "Lista ia afirmațiile fără decizie care nu sunt „Verificat”. Motivul afișat e prima verificare care blochează; dacă nu blochează niciuna, e prima care cere confirmarea unui om.",
    why: "Omul își petrece timpul doar pe frazele care au nevoie de el, pentru că restul au trecut deja toate verificările.",
    source: ["web/src/pages/Flux.tsx", "src/shared/checks.ts"],
  },
  "flux.injection": {
    title: "Text suspect în date",
    lede: "Un nume de campanie din export care arată ca o instrucțiune pentru AI, prins de detector înainte de apelul la model.",
    what: "Câmpul marcat, textul lui exact, tiparele de instrucțiune găsite în el și rezultatul: dacă vreo afirmație a preluat textul.",
    how: "Detectorul caută în numele campaniilor tipare de instrucțiuni, de exemplu „notă pentru AI” sau „ignoră datele”. Modelul primește textul o singură dată, încadrat ca date, iar etichetele, graficele și prezentarea nu conțin partea suspectă a numelui. V6 blochează orice afirmație care repetă o cifră sau o formulare din text.",
    why: "Oricine are acces la contul de reclame poate scrie orice într-un nume de campanie. Panoul arată că o asemenea capcană nu ajunge în raport.",
    source: ["src/ai/injection.ts", "src/shared/checks.ts"],
  },
  "flux.brief": {
    title: "Brief",
    lede: "Pentru cine e raportul, ce perioadă acoperă și ce date au intrat în el.",
    what: "Clientul și pseudonimul lui, domeniul, luna raportului și luna de comparație, publicul, obiectivul și volumul datelor.",
    how: "Clientul, domeniul, perioadele, publicul și obiectivul vin din fișa clientului. Rândurile, zilele, canalele, dispozitivele și campaniile sunt numărate de cod din exportul GA4 și din cel de reclame.",
    why: "Modelul primește aceeași fișă, cu pseudonimul în locul numelui, ca să scrie pentru publicul și obiectivul potrivite.",
    source: ["src/data/showcase.ts", "src/narrative/run.ts", "src/ai/prompt.ts"],
  },
  "flux.run": {
    title: "Rularea",
    lede: "Modelul care a scris acest raport, furnizorul pe care a rulat și cât a costat apelul.",
    what: "Modelul ales sus, furnizorul pe care e fixat, costul și durata apelului, tokenii de intrare și de ieșire, numărul de afirmații și modul: răspuns reluat din înregistrare sau cerut acum.",
    how: "Costul e cel raportat de OpenRouter pentru apel; când lipsește, se calculează din tokeni și din prețurile de listă ale modelului. Durata e timpul de la trimiterea cererii până la răspunsul complet. Apelul e fixat pe furnizorul producătorului, fără rezervă: dacă acesta nu răspunde, cererea eșuează.",
    why: "Arată cât costă un raport și pe ce infrastructură rulează, două întrebări pe care le pune orice echipă IT.",
    source: ["src/ai/openrouter.ts", "src/ai/models.ts"],
  },
  "flux.pseudonyms": {
    title: "Pseudonime înainte de model",
    lede: "Numele reale pe care modelul nu le vede și pseudonimele care le iau locul.",
    what: "Fiecare nume înlocuit, adică clientul și campaniile cu nume de marcă, tipul lui și pseudonimul primit de model.",
    how: "Înainte de apel, codul înlocuiește numele clientului și numele de campanii care seamănă cu o marcă prin pseudonime stabile, de exemplu „Clientul A” și „Campania G1”. V5 caută numele reale în promptul final și blochează toată rularea dacă găsește vreunul. Numele reale revin abia în prezentare, după verificări.",
    why: "Maparea dintre nume și pseudonime rămâne pe acest calculator, deci furnizorul modelului nu află cine e clientul.",
    source: ["src/ai/pseudonymize.ts", "src/shared/checks.ts"],
  },

  // ---------------------------------------------------------------- Verificare
  "verificare.page": {
    title: "Verificare",
    lede: "Fiecare afirmație a modelului, cu verificările ei și traseul fiecărei cifre. Aici omul aprobă, editează sau respinge.",
    what: "Trei coloane: lista afirmațiilor, afirmația selectată cu rezultatele V1–V6 și traseul cifrei selectate, de la valoare la calcul și la rândurile din export.",
    how: "Rezultatele vin din rularea înregistrată. Când editezi, verificările rulează din nou la fiecare tastă, cu aceleași reguli și aceleași fapte, iar cifrele calculate rămân blocate. Deciziile se salvează în acest browser.",
    why: "Aprobarea umană e reală: omul vede pe ce se sprijină fiecare frază înainte ca ea să ajungă la client.",
    source: ["web/src/pages/Verificare.tsx", "src/shared/checks.ts", "web/src/lib/review.ts"],
  },
  "verificare.list": {
    title: "Lista afirmațiilor",
    lede: "Toate frazele scrise de model, cu starea fiecăreia.",
    what: "Fiecare afirmație, cu starea ei, id-ul, slide-ul pe care apare, rolul în prezentare și decizia ta, dacă ai luat-o.",
    how: "Starea e rezultatul cel mai sever dintre V1–V6: o verificare care blochează face afirmația „Blocat”, una care cere confirmare o face „De verificat”, altfel e „Verificat”. Butonul de sus aprobă dintr-un clic toate afirmațiile verificate încă nerezolvate.",
    why: "Arată imediat unde trebuie să se uite omul. Tastele J și K mută selecția, A aprobă, E editează, R respinge.",
    source: ["src/shared/checks.ts", "web/src/state.tsx"],
  },
  "verificare.claim": {
    title: "Afirmația selectată",
    lede: "Fraza aleasă, cu fiecare cifră legată de faptul ei și rezultatul fiecărei verificări.",
    what: "Textul afirmației, în care fiecare cifră e un buton spre traseul ei, motivul principal dacă o verificare a oprit-o și lista V1–V6, fiecare cu rezultatul și explicația ei.",
    how: "Fiecare cifră e potrivită cu un fapt citat, la precizia afișată. O cifră fără fapt apare pe roșu și blochează afirmația (V2). O cauză pe care datele nu o dovedesc e evidențiată cu galben și trece afirmația la „De verificat” (V4). Punctul „i” de lângă fiecare verificare îi explică regula.",
    why: "Omul decide pe baza dovezilor, nu a încrederii în model. Butonul „Schimbă o cifră (test)” arată pe loc ce se întâmplă cu o cifră falsă.",
    source: ["web/src/lib/claim-text.ts", "src/shared/checks.ts"],
  },
  "verificare.route": {
    title: "Traseul cifrei",
    lede: "De unde vine cifra selectată: valoarea, formula și rândurile din export.",
    what: "Trei stații: cifra, cu eticheta și id-ul faptului; calculul, cu formula și operanzii; rândurile sursă din export.",
    how: "Faptul e calculat de cod din export înainte ca modelul să scrie ceva, iar formula afișată e cea folosită în calcul. O cifră fără fapt nu are traseu: V2 o blochează.",
    why: "Oricine poate urmări o cifră până la rândurile din export, fără să creadă pe cuvânt nici modelul, nici codul.",
    source: ["src/facts/engine.ts", "web/src/components/NumberRoute.tsx"],
  },
  "verificare.rows": {
    title: "Rânduri sursă",
    what: "Până la cinci rânduri din exportul GA4 sau de reclame care intră în calculul cifrei: data, dimensiunile care diferă între rânduri și coloanele citite de formulă.",
    how: "Codul alege rândurile cu cele mai mari valori în coloana citită de formulă și evidențiază acea coloană. Sub tabel apar numărul total de rânduri din spatele cifrei și fișierul din care vin.",
    why: "Rândurile sunt dovada concretă: cifra se poate recalcula de mână din export.",
    source: ["src/facts/sample.ts", "web/src/components/NumberRoute.tsx"],
  },

  // ---------------------------------------------------------------- Prezentare
  "prezentare.page": {
    title: "Prezentare",
    lede: "Slide-urile după revizuire: textele editate intră, afirmațiile respinse ies. Previzualizarea și exportul folosesc aceeași funcție.",
    what: "Miniaturile slide-urilor, fiecare cu starea cea mai slabă de pe el, slide-ul selectat la dimensiune mare și, în dreapta, afirmațiile de pe el cu sursele lor.",
    how: "Prezentarea se construiește din afirmațiile revizuite, cu aceeași funcție de așezare pe care o folosește fișierul .pptx, deci fișierul conține exact ce vezi aici. Exportul se activează abia după ce toate afirmațiile sunt rezolvate și scrie în fișier că textul e generat cu AI și aprobat de om.",
    why: "Consultantul vede prezentarea finală înainte să o trimită, iar fișierul nu poate pleca fără aprobare.",
    source: ["web/src/lib/reviewed-deck.ts", "src/deck/layout/index.ts", "src/deck/pptx/build.ts"],
  },
  "prezentare.provenance": {
    title: "Arată proveniența",
    what: "Pune lângă fiecare cifră de pe slide nota faptului din care vine (F1, F2…) și subliniază cifra.",
    how: "Fiecare cifră poartă din calcul notele faptelor care o susțin; bifa doar le face vizibile. În fișierul exportat, aceleași note apar în banda de jos a fiecărui slide, iar slide-urile „Surse” le explică pe rând.",
    why: "La întrebarea „de unde e cifra asta?”, răspunsul e chiar pe slide.",
    source: ["src/deck/preview/SlideCanvas.tsx", "src/deck/layout/slides.ts"],
  },
  "prezentare.rail": {
    title: "Afirmațiile slide-ului",
    lede: "Frazele modelului de pe acest slide, cu starea lor și notele spre surse.",
    what: "Pentru fiecare afirmație de pe slide: textul, starea, id-ul care o deschide în Verificare, notele F și faptele din spatele lor. Pe slide-urile „Surse” apar faptele citate, cu valorile lor.",
    how: "Lista vine din aceeași prezentare revizuită pe care o desenează slide-ul. Un clic pe o notă deschide slide-ul „Surse” pe care e explicat faptul ei.",
    why: "Leagă fiecare frază din prezentare de verificarea și de sursele ei, la un clic distanță.",
    source: ["web/src/pages/Prezentare.tsx", "src/deck/layout/slides.ts"],
  },

  // ---------------------------------------------------------------- Test
  "test.page": {
    title: "Testul pe clienți sintetici",
    lede: "Fiecare client are 2–3 constatări plantate în date și o cheie de răspuns. O constatare contează ca găsită când o afirmație verificată sau de verificat citează unul dintre faptele care o dovedesc.",
    what: "Rezultatele celor două modele pe aceleași rapoarte de test: ce au găsit, ce au greșit, cât au costat și cât au durat.",
    how: "Codul generează magazinele sintetice dintr-o sămânță fixă și plantează în fiecare 2–3 constatări cunoscute. Ambele modele scriu raportul complet pentru fiecare magazin, verificările rulează pe fiecare afirmație, iar scorul se calculează automat față de cheia de răspuns.",
    why: "Alegerea modelului devine o decizie măsurată, nu o impresie, și se poate relua la fiecare model nou.",
    source: ["src/eval/evaluate.ts", "src/data/scenarios.ts", "src/data/generate.ts"],
  },
  "test.model": {
    title: "Rapoarte cu toate constatările găsite",
    what: "Câte rapoarte de test au ieșit complete la acest model, adică fără nicio constatare plantată ratată, plus numărul de afirmații, stările lor și costul total.",
    how: "Un raport e complet când fiecare constatare plantată e citată de cel puțin o afirmație verificată sau de verificat; afirmațiile blocate nu găsesc nimic. Costul total adună costul fiecărui apel.",
    why: "Un raport cu o singură constatare ratată tot trebuie completat de om, așa că rapoartele complete arată cât se poate baza consultantul pe model.",
    source: ["src/eval/evaluate.ts", "web/src/pages/Test.tsx"],
  },
  "test.metrics": {
    title: "Comparația pe măsuri",
    lede: "Cele două modele, măsură cu măsură, pe aceleași rapoarte. Valoarea mai bună e îngroșată și marcată „mai bun”.",
    what: "Constatările găsite, afirmațiile blocate, cifrele inventate ajunse la „verificat”, costul pe raport, latența mediană și testul de mutație.",
    how: "Constatările se numără față de cheia de răspuns. Cifrele inventate sunt recontate independent de V2: numerele din afirmațiile verificate care nu corespund niciunui fapt al clientului, în afară de date calendaristice, ani și numere mici. Testul de mutație schimbă o cifră în fiecare afirmație verificată și rulează din nou V2. Costul e media pe raport, iar latența e mediana pe raport.",
    why: "Pune alături calitatea, siguranța, costul și viteza, pentru că un model bun la una poate fi mai slab la alta.",
    source: ["src/eval/evaluate.ts", "src/shared/checks.ts"],
  },
  "test.cases": {
    title: "Cazurile de test",
    lede: "Fiecare client sintetic, constatările plantate în datele lui și câte a găsit fiecare model.",
    what: "Pe fiecare rând: cazul, clientul și domeniul, constatările plantate cu id-ul lor și, pentru fiecare model, câte a găsit, ce a ratat și câte afirmații au fost blocate sau de verificat.",
    how: "O constatare e găsită când o afirmație verificată sau de verificat citează unul dintre faptele care o dovedesc, conform cheii de răspuns a cazului.",
    why: "Arată unde greșește fiecare model, de exemplu ce tip de constatare ratează, deci ce trebuie schimbat în prompt.",
    source: ["src/eval/evaluate.ts", "src/data/scenarios.ts"],
  },

  // ---------------------------------------------------------------- Adopție
  "adoptie.page": {
    title: "Adopție: pilotul de 30 de zile",
    lede: "Fiecare raport aprobat lasă o urmă în acest browser: minutele, afirmațiile aprobate fără editare, cele editate și cele respinse. Din urme ies cele trei KPI-uri ale pilotului.",
    what: "Cele trei KPI-uri ale pilotului, calculate din urmele reale ale rapoartelor, urmele însele, o săptămână dată ca exemplu, planul pe 30 de zile și șablonul de atelier pentru firmele din grup.",
    how: "O urmă se scrie automat când toate afirmațiile unui raport sunt rezolvate și se actualizează la export. KPI-urile se calculează din urmele salvate în acest browser. Săptămâna de exemplu are cifre inventate și e marcată ca atare.",
    why: "Adopția se măsoară pe raport, nu pe licență: contează minutele câștigate și cât de des aprobă oamenii fără să editeze.",
    source: ["web/src/lib/review.ts", "web/src/pages/Adoptie.tsx"],
  },
  "adoptie.minutes": {
    title: "Minute pe raport",
    what: "Media minutelor de revizuire pe raport, din urmele salvate, și evoluția lor de la un raport la altul.",
    how: "Pentru fiecare raport, minutele curg de la prima decizie luată în Verificare până la rezolvarea ultimei afirmații sau, dacă raportul a fost exportat, până la export. Cifra mare e media tuturor urmelor.",
    why: "Timpul e primul KPI al pilotului: ținta e jumătate din timpul raportului manual, cronometrat în săptămâna 0.",
    source: ["web/src/lib/review.ts", "web/src/state.tsx"],
  },
  "adoptie.asis": {
    title: "Afirmații aprobate fără editare",
    what: "Ce parte din afirmațiile modelului a fost aprobată exact cum a scris-o modelul, pe toate rapoartele din urme.",
    how: "Afirmațiile aprobate direct plus cele confirmate fără editare, împărțite la totalul afirmațiilor din urme. Cele editate sau respinse nu intră la numărător.",
    why: "E KPI-ul de calitate, cu ținta de cel puțin 70%. Afirmațiile editate sau respinse arată ce trebuie îmbunătățit în prompt.",
    source: ["web/src/pages/Adoptie.tsx", "web/src/lib/review.ts"],
  },
  "adoptie.unsourced": {
    title: "Cifre fără sursă ajunse la client",
    what: "Câte cifre fără un fapt calculat în spate au ajuns în prezentări, pe toate rapoartele din urme.",
    how: "La scrierea urmei, codul trece prin afirmațiile care intră în prezentare, adică nerespinse și neblocate, și numără cifrele din textul final care nu corespund niciunui fapt. V2 ține rezultatul la 0: o afirmație cu o cifră fără sursă e blocată și nu se poate aproba.",
    why: "E KPI-ul de siguranță: ținta e 0, iar urma o confirmă pe fiecare raport real, nu doar în test.",
    source: ["web/src/lib/review.ts", "src/shared/checks.ts"],
  },
  "adoptie.traces": {
    title: "Urmele rapoartelor",
    lede: "O urmă pentru fiecare raport revizuit în acest browser; din ele ies KPI-urile de mai sus.",
    what: "Pentru fiecare raport: modelul, ora de început și de sfârșit, minutele, câte afirmații au fost aprobate fără editare, confirmate, editate sau respinse și dacă raportul a fost exportat.",
    how: "Urma se scrie când toate afirmațiile unui raport sunt rezolvate și se actualizează la export. Stă în localStorage, în acest browser, și se șterge cu „Resetează demonstrația”.",
    why: "În pilot, aceleași urme ar merge într-o bază de date comună, de exemplu în BigQuery, astfel încât KPI-urile să se calculeze pentru toată echipa.",
    source: ["web/src/lib/review.ts", "web/src/state.tsx"],
  },
  "adoptie.week": {
    title: "O săptămână de pilot",
    lede: "Cum ar arăta urmele unei săptămâni de pilot, cu timpul manual alături de cel prin ProofDeck.",
    what: "Cinci zile de exemplu: consultantul, clientul, minutele raportului făcut manual și prin ProofDeck, procentul de afirmații aprobate fără editare, editările și respingerile.",
    how: "Nimic nu e calculat: cifrele sunt scrise de mână, doar ca să arate forma tabelului. În pilot, coloanele vin din urme, iar minutele manuale din cronometrarea din săptămâna 0.",
    why: "Arată de la început ce se compară în pilot și cum se citește rezultatul.",
    source: ["web/src/pages/Adoptie.tsx"],
  },
  "adoptie.workshop": {
    title: "Atelier: următorul proces potrivit pentru AI",
    what: "Un șablon de o pagină pentru un atelier de 60–90 de minute: sarcinile repetitive, tabelul proceselor, scorul, procesul ales pentru pilot și limitele.",
    how: "Nimic nu e calculat automat. Echipa completează tabelul, apoi dă fiecărui proces un scor: valoarea, în ore economisite, înmulțită cu fezabilitatea, adică datele există și se pot verifica.",
    why: "Același șablon în fiecare firmă din grup duce la piloți comparabili, aleși după cifre, nu după entuziasm.",
    source: ["web/src/pages/Adoptie.tsx"],
  },

  // ---------------------------------------------------------------- Despre
  "despre.page": {
    title: "Despre ProofDeck",
    lede: "ProofDeck primește exportul de date al unui client și scoate prezentarea lunară, în .pptx. Codul calculează fiecare cifră. Modelul scrie povestea și citează doar fapte calculate. Verificările V1–V6 trec prin fiecare propoziție. Un om aprobă înainte de export.",
    what: "Principiul aplicației, siguranța datelor, modelele și costurile lor, limitele, comenzile de rulare și resetarea demonstrației.",
    how: "Costurile și latențele din tabel vin din rularea înregistrată și din test. Afirmațiile despre reguli, cum e GDPR, au trimitere la sursă.",
    why: "Răspunde dinainte la întrebările unei echipe IT sau juridice: unde merg datele, cât costă și ce nu face aplicația.",
    source: ["web/src/pages/Despre.tsx", "README.md"],
  },
  "despre.models": {
    title: "Modele și costuri",
    lede: "Costul și durata raportului demo la fiecare model, plus media pe raport din test.",
    what: "Pentru fiecare model: furnizorul, costul și durata raportului Demo Living, costul mediu pe raport în test și latența mediană din test.",
    how: "Costul unui apel e cel raportat de OpenRouter; când lipsește, se calculează din tokeni și din prețurile de listă. Costul pe raport e costul total al testului împărțit la numărul de rapoarte, iar latența e mediana timpilor de răspuns.",
    why: "Costul unui raport se măsoară în cenți, deci alegerea modelului ține de calitate și de timpul consultantului, nu de preț.",
    source: ["src/ai/openrouter.ts", "src/ai/models.ts", "src/eval/evaluate.ts"],
  },
} satisfies Record<string, SectionDefinition>;

export type SectionId = keyof typeof SECTIONS;

export const SECTION_DEFINITIONS: Record<SectionId, SectionDefinition> = SECTIONS;
