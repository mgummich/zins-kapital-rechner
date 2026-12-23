# Handoff: Zins-Kapital-Rechner (Immobilienfinanzierungs-Rechner)

## Overview
A single-page web app for German private investors that answers one question about a **rented
investment property**: *is more equity (Eigenkapital) worth it, or is a slightly higher interest
rate — combined with the tax benefit and keeping capital invested elsewhere — the better move?*

Two modes, switched by a segmented toggle in the header:
1. **A vs. B** — two financing scenarios side by side.
2. **EK-Optimum** — one property, an equity **slider**, result shown as a curve with the optimum marked.

Audience has **no finance/tax background**, so every input carries a short, jargon-free help text and
there is a plain-language "In Klartext" result sentence plus a glossary.

## About the Design Files
Unlike a typical HTML mock, **these files are production-ready vanilla code**, built to the stated
constraints: plain HTML + CSS + a single ES-module, **no framework, no build step**. They are meant to
drop into the existing project alongside the real calculation engine.

- `index.html` — semantic markup + the complete `<style>` block (light/dark, responsive).
- `ui.js` — **the presentation layer** (the single ES module): field + help rendering, `leseConfig()`,
  `renderAB()` / `renderEK()`, glossary, plain-language result, and all Chart.js configs.
- `calc.js` — a **DEMO** calculation engine so the page renders live. **Replace this** with the real
  engine. The exported signatures are the integration contract (see below).

> If you are integrating into an existing app that already has `calc.js`, keep it and delete the demo.
> If you are recreating the UI in a framework (React/Vue/etc.), treat `index.html`/`ui.js` as the exact
> visual + behavioral spec and port them to your component patterns.

## Fidelity
**High-fidelity.** Final colors, typography, spacing, states, and interactions. Recreate pixel-accurately.

## Integration contract (what the UI expects from the engine)
`ui.js` imports these from `./calc.js` and never touches the math itself:

```js
berechneSzenario(cfg, fin) -> {
  darlehen, jahre:[…], vermoegenSerie:[…], immoEigenSerie:[…], portfolioSerie:[…],
  cashflowSerie:[…], cashflowJ1 /* €/year, /12 = €/month */, endvermoegen, ekRendite,
  restschuldEnde, immoWertEnde
}
kritischeAltRendite(cfg) -> number | null   // tipping-point alt-return where A == B
schnittJahr(serA, serB)  -> number | null   // 1-based year where the two wealth curves cross
berechneEK(cfg) -> { punkte:[{eigenkapital,ltv,zins,endvermoegen,immoEigen,portfolio}], optimum, eMin, eMax, beleihungswert }
```

`cfg` is produced by `leseConfig()` in `ui.js` (reads the DOM). Its keys map 1:1 to the input schema
(`FELDER`, `FIN_FELDER`) plus `cfg.A`, `cfg.B` (per-scenario finance objects) and `cfg.ek` (EK-mode
params incl. the editable `ltvTiers`). If your real engine uses different field names, adapt `leseConfig`
only — nothing else.

## Screens / Views

### 1. Header (sticky, both modes)
- **Layout:** `max-width 1240px`, horizontal flex, `gap 20px`, wraps on narrow. Blurred translucent bar
  (`backdrop-filter: blur(12px)`, bg = `color-mix(bg 82%, transparent)`), bottom `1px` border.
- **Components:**
  - Brand: 38×38 gradient tile (radius 11px, blue→violet), title `16px/700`, subtitle `12.5px muted`.
  - **Segmented mode toggle** (`#mode-toggle`): pill group, `inset` bg, 3px padding, radius 12px. Active
    button = surface bg + `--shadow`, colored dot (A = `--a` blue, EK = `--accent-2` teal). `role=tablist`.
  - **"Erweiterte Felder"** switch (`#adv-toggle`): reveals advanced fields app-wide via `body.show-adv`.

### 2. Inputs column (left, `minmax(0,400px)`)
Collapsible `<details class="group">` cards (radius 16px, `--shadow`), custom chevron. Groups:
`Objekt & Kauf`, `Abschreibung (AfA)`, `Miete`, `Laufende Kosten`, `Steuer`, `Annahmen & Vergleich`.
Then a **Finanzierung** card:
- **A vs. B mode:** two columns (`fin-a` / `fin-b`) with colored tab headers (blue/red dot), divider between.
- **EK mode:** single column + **editable LTV→Zins table** (`#ltv-body`) + **equity slider** (`#ek_slider`,
  max bound to *Verfügbares Kapital*, live `<output>` in `--a`).
- **Field anatomy:** label (`13.5px/500`) + `?` help button (18px circle) → toggles an inset help panel
  (`role=note`) with **Was ist das? / Wo finde ich den Wert? / Beispiel** (example in accent, tabular).
  Number inputs: right-aligned, tabular numerals, unit suffix chip; `inputmode="decimal"`; de-DE format on
  blur (`.` thousands, `,` decimals). Toggles are 42×24 switches. Advanced fields carry `data-adv` and are
  hidden unless `body.show-adv`.

### 3. Results column (right, sticky at `top:78px` ≥941px; on mobile moves **above** inputs via `order:-1`)
- **Fazit banner** (`#fazit`, `aria-live`): 46px rounded badge (winner letter / ✓), bold title with the
  **€ difference**, sub-line with the **tipping-point rate**. Left border + faint tint in the winner color
  (A = blue, B = red).
- **"In Klartext"** card: pencil icon + one plain-language sentence interpreting the result.
- **KPI grid** (`#kpis`, `auto-fit minmax(165px)`):
  - **Primary (emphasized):** `Endvermögen nach N Jahren · A` and `· B` — big `29px` numbers, tinted card,
    span 2 cols ≥560px, winner marked `★ bestes Ergebnis`. **This is the primary metric.**
  - Cashflow/Monat (Jahr 1) A & B — colored by sign (`--pos` / `--neg`), `signDisplay:always`.
  - EK-Rendite p. a. A & B — **subdued** (muted, no shadow, smaller).
  - **Kritische Alternativrendite (A↔B)** — subdued, shared.
  - (EK mode swaps in: Endvermögen at chosen EK / at optimum / difference / LTV / Beleihungswert.)
- **Chart card 1** (`#chart-line`, 280px): A vs. B **wealth-over-time line** (A blue, B red) with dashed
  **tipping-point marker**; EK mode → **Endvermögen over the equity axis** with the optimum marked.
- **Chart card 2** (`#chart-bar`, 280px): A vs. B **Endvermögen bar** (winner saturated, loser soft); EK
  mode → **stacked area** (property equity vs. side portfolio).
- Each chart has a `<details>` **data-table alternative** (accessibility).
- **Glossary** `<details>` "Begriffe einfach erklärt".
- **Disclaimer** (dashed card): planning tool, not tax/legal advice, interest deductible only when renting.

## Interactions & Behavior
- **Live recalculation:** any `input`/`change` in `#app` schedules `rechne()` via `requestAnimationFrame`.
- **Mode toggle:** sets `body.dataset.mode` (`ab`/`ek`); `.only-ab` / `.only-ek` control which finance UI
  and legend show; chart titles + datasets rebuilt.
- **Help buttons:** toggle `aria-expanded` + panel `hidden` (event delegation).
- **Number fields:** raw on focus, de-DE formatted on blur.
- **Slider:** live `<output>`; `max` re-bound to *Verfügbares Kapital* each render; nearest sweep point is
  highlighted with a "gewählt" marker on the curve.
- **Dark/light:** pure `prefers-color-scheme`. Charts re-read CSS variables and redraw on scheme change
  (`matchMedia('(prefers-color-scheme: dark)').addEventListener('change', …)`).
- **Responsive:** ≤940px single column (results first); ≤520px finance columns stack; charts shrink to 230px.

## State Management
- `MODE` (`'ab' | 'ek'`) — current mode.
- `charts{}` — live Chart.js instances (destroyed/rebuilt per render).
- All input **state lives in the DOM**; `leseConfig()` reads it on every recalc. No external store needed.
  If porting to a framework, mirror `FELDER`/`FIN_FELDER`/`FIN_DEFAULTS`/`EK_DEFAULTS`/`LTV_TIERS_DEFAULT`
  into your form state and call the engine on change.

## Design Tokens (exact)
Defined as CSS custom properties on `:root`, overridden in `@media (prefers-color-scheme: dark)`.

**Light** — bg `#f5f6f8` · surface `#ffffff` · surface-2 `#fafbfc` · inset `#f2f4f7` · text `#14171c` ·
muted `#626b78` · faint `#8b94a1` · border `#e6e9ef` · border-strong `#d7dce4` ·
**A (blue) `#2b5fd0`** · a-soft `#c3d1f2` · a-tint `#eef3fd` · **B (red) `#cf454c`** · b-soft `#eabcbe` ·
b-tint `#fdeeee` · pos `#12855c` · neg `#cf454c` · **accent-2 (teal) `#1f9a95`** · marker `#7a828f` ·
chart-grid `#edeff3`.

**Dark** — bg `#0d1014` · surface `#14181e` · surface-2 `#171c23` · inset `#1b212a` · text `#e7eaf0` ·
muted `#98a1af` · faint `#6c7686` · border `#232a33` · border-strong `#2c3540` · A `#5f8cf2` ·
a-soft `#2f4470` · a-tint `#182238` · B `#ef7a72` · b-soft `#5f3536` · b-tint `#2b1a1b` · pos `#43c393` ·
neg `#ef7a72` · accent-2 `#3cbdb8` · marker `#8b93a2` · chart-grid `#232a33`.

**Type:** Hanken Grotesk (400/500/600/700), fallback `system-ui`. Base `15px`, tabular numerals on figures.
**Radius:** cards 16px, controls/small 11px. **Shadows:** `--shadow`, `--shadow-lg` (see `:root`).
**Spacing:** card gaps 12–16px; group padding 15–18px; `main` gap `clamp(16px,2.4vw,28px)`; max width 1240px.

## Color conventions (must stay consistent everywhere)
- **Scenario A = blue (`--a`)**, **Scenario B = red (`--b`)** — banner, KPIs, lines, bars, legend, dots.
- Positive cashflow = green (`--pos`), negative = red (`--neg`).
- EK-mode accent / side-portfolio = teal (`--accent-2`). Tipping-point / optimum marker = `--marker` dashed.

## Assets
The **Hanken Grotesk** web font is self-hosted in `fonts/` (latin subset, variable weight 400–700, SIL OFL 1.1),
so no visitor IP goes to Google (GDPR). The only external asset is **Chart.js 4.4.6** from jsDelivr, pinned with
the same Subresource Integrity hash as the existing app. Both pages ship a Content-Security-Policy meta tag.

## Files
- `index.html` — markup + styles (light/dark, responsive).
- `ui.js` — presentation layer (single ES module). **The design spec in code.**
- `calc.js` — **demo** engine; replace with the real one (keep the exported signatures).
- `screenshots/` — reference captures of each mode in light and dark.
