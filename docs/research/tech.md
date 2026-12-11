# ProofDeck: verified tech facts (2026-12-10)

Sources: live APIs, official docs, or a local test **[T]** (Node 22.17, pptxgenjs 4.0.1, PowerPoint 16, en-US Windows). No live completion ran (no OpenRouter key).

## 0. Breakers

1. Claude 5.5 endpoints don't list `temperature`/`top_p` [4][5]. With `require_parameters: true`, sending them leaves no eligible endpoint [2]. Don't send them to Claude.
2. Claude 5.5 endpoints don't support `tool_choice` `required` or a named function [4][5]. Use `response_format`, not forced tool calls.
3. `amazon-bedrock` and `claude-on-aws` lack `structured_outputs` for both Claude models [4][5].
4. `zdr: true` with `only: ["anthropic"]` matches nothing, because first-party Anthropic isn't ZDR [8].
5. Failures can arrive as HTTP 200: reasoning can exhaust `max_tokens` (`finish_reason: "length"`, empty content), and the body can hold `error` or `choices[0].error` [13].
6. Fontsource ships only WOFF2/WOFF [42], PowerPoint uses TTF/OTF [31], and pptxgenjs can't embed fonts [27], so a font the viewer lacks is substituted.

## 1. OpenRouter

**Models (live)** [3][4][5][6]

| Model | $/M in–out | Endpoints with `structured_outputs` |
|---|---|---|
| `google/gemini-4-hydrogen` | 1.50–7.50 | all: `google-vertex/global`, `google-ai-studio`, their `/priority` tiers, and `google-ai-studio/flex` (0.75–3.75) |
| `anthropic/claude-sonnet-5.5` | 2–10 | `anthropic`, `google-vertex/global`, `azure/global` (degraded today) |
| `anthropic/claude-haiku-5.5` | 0.10–0.50 (0.50–2.50 from 100k prompt tokens) | `anthropic`, `google-vertex/global`, `azure/global` |

**Strict schema, one provider, no fallback** [1][2]

```json
{
  "model": "anthropic/claude-sonnet-5.5",
  "messages": [{ "role": "user", "content": "…" }],
  "max_tokens": 8000,
  "response_format": {
    "type": "json_schema",
    "json_schema": { "name": "deck_spec", "strict": true,
      "schema": { "type": "object", "properties": {}, "required": [], "additionalProperties": false } }
  },
  "provider": { "only": ["anthropic"], "allow_fallbacks": false, "require_parameters": true }
}
```

- Slugs: `anthropic`, Vertex AI `google-vertex`, AI Studio `google-ai-studio` [2][3]. `"only": ["google-vertex"]` matches every Vertex region but no tier endpoint such as `/global/priority`. Exact pin: `"order": ["google-vertex/global"], "allow_fallbacks": false` [2].
- Without `order`, `allow_fallbacks: false` keeps only the top-ranked endpoint. No `only` match: 404 [2]. No provider meets the routing rules: 503 [13].
- `require_parameters` stops OpenRouter dropping `json_schema` but doesn't guarantee strict enforcement, so validate the JSON [1][2]. OpenRouter adds Anthropic's structured-outputs header itself [2].
- `GET /api/v1/generation?id=gen-…` shows `provider_name`, `data_region`, `total_cost` [12].

**Schema limits** [15][16][17]

| | Anthropic | Gemini |
|---|---|---|
| `additionalProperties` | must be `false` | allowed (Gemini API); unlisted for Vertex |
| `enum` | strings/numbers/bools/null; casing not guaranteed | strings, numbers; Vertex rejects `""` |
| nullable | `["string","null"]` is a union, max 16 per request | type array with `"null"` |
| `minimum`/`maximum` | 400 | enforced |
| `minLength`/`maxLength` | 400 | silently stripped |
| `oneOf`, `not`, recursion | unsupported | `anyOf`, `$ref` OK |
| arrays | `minItems` 0 or 1 only | `minItems`/`maxItems` enforced |
| complexity | max 24 optional params, else 400 | 400 `INVALID_ARGUMENT` |

Portable subset: `additionalProperties: false` everywhere, all properties `required`, string enums, no constraints, no `oneOf`/`$ref`, few nullables; Claude outputs required properties first [15]. OpenRouter's Vertex translation is undocumented and Gemini schema issues via OpenRouter are reported [18], so smoke-test each model once.

**Data policy and EU** [7][8][9][10]

- `provider.data_collection: "deny"` (default `"allow"`) [2]. `provider.zdr: true` keeps ZDR endpoints, plus Safety Retention ones unless the account is "ZDR only" (self-serve default allows them) [7].
- ZDR list [8]: Gemini `google-vertex/global` (Safety Retention: since 18 Oct 2026 Google may keep flagged prompts up to 90 days [7]); Claude 5.5 `google-vertex/global`, `amazon-bedrock`.
- EU: `https://eu.openrouter.ai/api/v1/…`, Business/Enterprise only, fails closed; Vertex `global` is ineligible [9]. EU endpoints [10]: Gemini `google-vertex/eu` (1.65–8.25); Claude 5.5 `google-vertex/europe` (structured outputs), `amazon-bedrock/eu-west-1` (none). No first-party Anthropic.

**Usage** [11]: always returned; `usage: {include: true}` is deprecated. Fields: `usage.prompt_tokens`, `completion_tokens`, `total_tokens`, `cost` (credits), `prompt_tokens_details.cached_tokens`, `cache_write_tokens`, `completion_tokens_details.reasoning_tokens`, `cost_details.upstream_inference_cost`.

**Errors and limits** [13][14]

- Shape `{"error": {"code", "message", "metadata"}}`; live 401 [T]: `{"error":{"message":"No cookie auth credentials found","code":401}}`. Branch on `error.metadata.error_type` (`rate_limit_exceeded`, `provider_overloaded`, `context_length_exceeded`, `refusal`).
- 402 credits (`limit_source: "openrouter_in_flight_budget"`: wait `Retry-After`); 403 moderation (Claude is moderated [6]), guardrail, budget, refusal; 408 timeout; 429 (`Retry-After`); 502 provider error; 503 no provider. Paid models have no platform request cap; 429s come from providers [14].

## 2. pptxgenjs

- Latest **4.0.1** (2025-06-26) [19]. `import pptxgen from "pptxgenjs"` works in Node 22 [T]. `await pres.writeFile({ fileName })`; `pres.write({ outputType: "nodebuffer" })` for a buffer [25][27].
- Charts: `slide.addChart(pres.charts.BAR | LINE | DOUGHNUT, [{ name, labels, values }], opts)` [20]. Options [27], all rendered [T]: `chartColors` (hex, no `#`), `valGridLine`/`catGridLine: { color, size, style: "solid"|"dash"|"dot"|"none" }`, `showValAxisTitle` + `valAxisTitle`, `showCatAxisTitle` + `catAxisTitle`, `showValue`, `dataLabelFormatCode`, `valAxisLabelFormatCode`, `dataLabelPosition`, `showLegend`, `legendPos`, `barDir: "col"`, `lineDataSymbol`, `holeSize`, `showPercent`. Defaults: bar/line labels `#,##0`, doughnut `0%` with `showPercent`, value axis `General`, so set it [27]. Charts are native, with an embedded workbook [T].
- **Romanian numbers** [T]: PowerPoint uses the viewer's OS separators, so `#,##0.0` shows `98,765.4` here. `[$-418]` and `lang: "ro-RO"` change nothing. Dot thousands for non-negative integers: `[>=1000000]#\.###\.##0;[>=1000]#\.##0;0` gives `1.235`, `98.765`, axis `120.000`. A decimal comma can't be forced without scaling the data. Decision: integers and `0%` in charts; decimals in text and tables via `Intl.NumberFormat("ro-RO")` (`1.234,5`, `12,3 %` with a no-break space).
- Text: `slide.addText([{ text, options }], box)`; runs take `superscript: true`, `hyperlink: { url, tooltip }`, `breakLine` [21]. Tables: `slide.addTable(rows, { colW, fontFace, border })`, cells `{ text, options: { bold, fill: { color }, align } }` [22]. Notes: `slide.addNotes(text)` [23]. Masters: `pres.defineSlideMaster({ title, background, objects, slideNumber })`, then `pres.addSlide({ masterName })` [24]. `pres.layout = "LAYOUT_WIDE"` (13.33 × 7.5 in) [26]. `fontFace` per object, or `pres.theme = { headFontFace, bodyFontFace }` [27].
- Google Slides turns imported PPTX charts into images, not editable charts [28] (Google doesn't document this).
- PNG without LibreOffice: PowerPoint 16 **is installed** here; COM `Presentations.Open(path, -1, 0, 0)` plus `Slide.Export(file, "PNG", 1600, 900)` rendered every slide [T][29]. Local QA only, since Microsoft doesn't support unattended server-side Office automation [30]. Keep the HTML preview for the app.

## 3. GA4 terms [32][33][35]

| UI (EN) | Data API | RO help center |
|---|---|---|
| Sessions | `sessions` | Sesiuni |
| Total users | `totalUsers` | Număr total de utilizatori |
| Active users | `activeUsers` | Utilizatori activi |
| Engaged sessions | `engagedSessions` | Sesiuni cu interacțiune |
| Engagement rate | `engagementRate` | Rata de interacțiune |
| Key events | `keyEvents` | Evenimente cheie |
| Session key event rate | `sessionKeyEventRate` | Rata de evenimente cheie din sesiune |
| Ecommerce purchases | `ecommercePurchases` | Achiziții de comerț electronic |
| Purchase revenue | `purchaseRevenue` | Venit din achiziții |
| Total revenue | `totalRevenue` | Venit total |
| Average purchase revenue | `averagePurchaseRevenue` | Venitul mediu generat de achiziții |
| Session default channel group | `sessionDefaultChannelGroup` | Grup de canale prestabilit pentru sesiune |
| Device category | `deviceCategory` | Categorie de dispozitive |
| Ads cost | `advertiserAdCost` | Costul anunțurilor |
| Ads clicks | `advertiserAdClicks` | Clicuri pe anunțuri |
| Return on ad spend | `returnOnAdSpend` | Rentabilitatea cheltuielilor publicitare |

- Key events replaced Analytics "conversions" (announced 21 March 2024); "conversion" is now a Google Ads term [36][37]. The RO Ads page still says "Conversii" [35].
- Reports show only active users [39]. API rates are fractions (0.7239 = 72.39 %) [32].
- ROAS = total revenue (purchase + subscription + ad revenue, minus refunds) ÷ ads cost [32]. Path: Advertising › Key event performance › "Google Ads"; needs a linked Ads account and a key event [35]. The metrics reference names them "Google Ads cost/clicks" (RO "Costul Google Ads", "Clicuri Google Ads"); device values are desktop, mobile, tablet [33].
- Default channel groups, EN → RO [34]: Affiliates → Afiliați; AI Assistant → Asistent AI (added 13 May 2026 [38]); Audio; Cross-network → Pe mai multe rețele; Direct; Display → Rețeaua de display; Email → E-mail; Mobile Push Notifications → Notificări push pe mobil; Organic Search → Căutare organică; Organic Shopping → Cumpărături organice; Organic Social → Rețele sociale organice; Organic Video → Videoclipuri organice; Paid Other → Altele cu plată; Paid Search → Căutare plătită; Paid Shopping → Cumpărături cu plată; Paid Social → Publicitate cu plată în rețele sociale; Paid Video → Videoclipuri cu plată; Referral → Recomandare; SMS; Unassigned → Neatribuită. Since 7 Dec 2026, imported offline events can show as "unassigned imported" [38]. The API returns English values; whether the RO UI translates them is unverified.

## 4. Fontsource [40][41][42]

Every font below has `@fontsource/<id>` and `@fontsource-variable/<id>` at 5.3.1, except IBM Plex Mono (static only, 5.3.2). All include `latin-ext` (ă â î ș ț).

| Font (`<id>`) | Static weights | Variable axes | Italic |
|---|---|---|---|
| Instrument Sans (`instrument-sans`) | 400–700 | wght 400–700, wdth 75–100 | yes |
| Geist (`geist`) | 100–900 | wght 100–900 | yes |
| Geist Mono (`geist-mono`) | 100–900 | wght 100–900 | yes |
| IBM Plex Sans (`ibm-plex-sans`) | 100–700 | wght 100–700, wdth 75–100 | yes |
| IBM Plex Mono (`ibm-plex-mono`) | 100–700 | none | yes |
| JetBrains Mono (`jetbrains-mono`) | 100–800 | wght 100–800 | yes |
| Space Grotesk (`space-grotesk`) | 300–700 | wght 300–700 | no |
| Schibsted Grotesk (`schibsted-grotesk`) | 400–900 | wght 400–900 | yes |
| Hanken Grotesk (`hanken-grotesk`) | 100–900 | wght 100–900 | yes |

Variable: `import "@fontsource-variable/geist"`, then `font-family: "Geist Variable"`; italic via `/wght-italic.css`, width via `/standard.css` [41]. Static: `index.css` loads only 400, so import `/{weight}.css` per weight; family "Geist" [42].

## Sources

1. https://openrouter.ai/docs/guides/features/structured-outputs
2. https://openrouter.ai/docs/guides/routing/provider-selection
3. https://openrouter.ai/api/v1/models/google/gemini-4-hydrogen/endpoints
4. https://openrouter.ai/api/v1/models/anthropic/claude-sonnet-5.5/endpoints
5. https://openrouter.ai/api/v1/models/anthropic/claude-haiku-5.5/endpoints
6. https://openrouter.ai/api/v1/models
7. https://openrouter.ai/docs/guides/features/zdr
8. https://openrouter.ai/api/v1/endpoints/zdr
9. https://openrouter.ai/docs/guides/features/in-region-routing
10. https://eu.openrouter.ai/api/v1/models/google/gemini-4-hydrogen/endpoints (same path for the Claude models)
11. https://openrouter.ai/docs/cookbook/administration/usage-accounting
12. https://openrouter.ai/docs/api/api-reference/generations/get-request-&-usage-metadata-for-a-generation
13. https://openrouter.ai/docs/api_reference/errors-and-debugging
14. https://openrouter.ai/docs/api_reference/limits
15. https://platform.claude.com/docs/en/build-with-claude/structured-outputs
16. https://ai.google.dev/gemini-api/docs/structured-output
17. https://docs.cloud.google.com/vertex-ai/generative-ai/docs/multimodal/control-generated-output
18. https://github.com/pydantic/pydantic-ai/issues/3617
19. https://registry.npmjs.org/pptxgenjs
20. https://gitbrent.github.io/PptxGenJS/docs/api-charts/
21. https://gitbrent.github.io/PptxGenJS/docs/api-text/
22. https://gitbrent.github.io/PptxGenJS/docs/api-tables/
23. https://gitbrent.github.io/PptxGenJS/docs/speaker-notes/
24. https://gitbrent.github.io/PptxGenJS/docs/masters/
25. https://gitbrent.github.io/PptxGenJS/docs/usage-saving/
26. https://gitbrent.github.io/PptxGenJS/docs/usage-pres-options/
27. https://github.com/gitbrent/PptxGenJS/blob/v4.0.1/types/index.d.ts
28. https://www.thinkcell.com/en/resources/kb/0224
29. https://learn.microsoft.com/en-us/office/vba/api/powerpoint.slide.export
30. https://support.microsoft.com/en-us/topic/considerations-for-server-side-automation-of-office-48bcfe93-8a89-47f1-0bce-017433ad79e2
31. https://support.microsoft.com/en-us/office/embed-fonts-in-documents-or-presentations-cb3982aa-ea76-4323-b008-86670f222dbc
32. https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema
33. https://support.google.com/analytics/answer/9143382 (RO: `?hl=ro`)
34. https://support.google.com/analytics/answer/9756891 (RO: `?hl=ro`)
35. https://support.google.com/analytics/answer/14617038 (RO: `?hl=ro`)
36. https://support.google.com/analytics/answer/13965727
37. https://blog.google/products/marketingplatform/analytics/evolving-google-analytics-for-more-insightful-measurement/
38. https://support.google.com/analytics/answer/9164320
39. https://support.google.com/analytics/answer/12253918
40. https://api.fontsource.org/v1/fonts/geist and https://api.fontsource.org/v1/variable/geist (same pattern per font)
41. https://fontsource.org/docs/getting-started/variable
42. https://cdn.jsdelivr.net/npm/@fontsource-variable/geist@5.3.1/index.css and https://cdn.jsdelivr.net/npm/@fontsource/geist@5.3.1/index.css
