/* =====================================================================
   ui.js — Präsentationsschicht (einziges ES-Modul)
   ---------------------------------------------------------------------
   Verantwortlich für: Felder + Hilfetexte rendern, Konfiguration aus
   dem DOM lesen (leseConfig), Ergebnisse darstellen (renderAB/renderEK),
   Chart.js-Konfigurationen, Glossar, Klartext-Interpretation.
   Der Rechenkern (calc.js) wird nur importiert, nicht verändert.
   ===================================================================== */

import {
  berechneSzenario,
  berechneEK,
  kritischeAltRendite,
  schnittJahr,
} from "./calc.js";

/* ---------------------------------------------------------------------
   Farben — A = Blau, B = Rot (überall konsistent)
   Werden aus den CSS-Variablen gelesen, damit Light/Dark automatisch passt.
--------------------------------------------------------------------- */
const cssVar = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const COL = () => ({
  a: cssVar("--a"),
  b: cssVar("--b"),
  aSoft: cssVar("--a-soft"),
  bSoft: cssVar("--b-soft"),
  pos: cssVar("--pos"),
  neg: cssVar("--neg"),
  grid: cssVar("--chart-grid"),
  text: cssVar("--muted"),
  accent2: cssVar("--accent-2"),
});

/* ---------------------------------------------------------------------
   Zahlformate (de-DE): € ohne Nachkommastellen, % mit einer Stelle
--------------------------------------------------------------------- */
const nfEuro = new Intl.NumberFormat("de-DE", {
  style: "currency", currency: "EUR", maximumFractionDigits: 0,
});
const nfEuro2 = new Intl.NumberFormat("de-DE", {
  style: "currency", currency: "EUR", maximumFractionDigits: 0, signDisplay: "always",
});
const nfPct = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
});
const nfNum = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const euro = (v) => nfEuro.format(Math.round(v || 0));
const euroSign = (v) => nfEuro2.format(Math.round(v || 0));
const pct = (v) => `${nfPct.format(v || 0)}\u00A0%`;

/* =====================================================================
   FELD-SCHEMA — jede Eingabe mit kurzem, jargonfreiem Hilfetext
   help: { was: "Was ist das?", wo: "Wo finde ich den Wert?", bsp: "Beispiel" }
   adv:  true  -> nur sichtbar, wenn "Erweitert" aktiviert ist
   ===================================================================== */
const GROUPS = [
  { id: "objekt", titel: "Objekt & Kauf", offen: true,
    hinweis: "Die harten Fakten aus dem Kaufvertrag." },
  { id: "afa", titel: "Abschreibung (AfA)", offen: false,
    hinweis: "Der steuerliche Wertverlust des Gebäudes." },
  { id: "miete", titel: "Miete", offen: true,
    hinweis: "Ihre Einnahmen aus der Vermietung." },
  { id: "kosten", titel: "Laufende Kosten", offen: false,
    hinweis: "Was jährlich für die Bewirtschaftung anfällt." },
  { id: "steuer", titel: "Steuer", offen: false,
    hinweis: "Ihre persönliche steuerliche Situation." },
  { id: "annahmen", titel: "Annahmen & Vergleich", offen: false,
    hinweis: "Zukunftsannahmen und die Vergleichs­rendite." },
];

const FELDER = [
  // --- Objekt & Kauf ---
  { g: "objekt", k: "kaufpreis", label: "Kaufpreis", einheit: "€", typ: "num",
    step: 1000, def: 350000,
    help: { was: "Der reine Preis der Immobilie ohne Nebenkosten.",
      wo: "Steht im Kaufvertrag oder Exposé.", bsp: "z. B. 350.000 €" } },
  { g: "objekt", k: "grundstuecksanteil", label: "Grundstücksanteil", einheit: "%", typ: "num",
    step: 1, def: 20,
    help: { was: "Anteil von Grund und Boden am Kaufpreis. Boden nutzt sich nicht ab und wird NICHT abgeschrieben – nur das Gebäude senkt Ihre Steuer.",
      wo: "Kaufvertrag oder Bodenrichtwert der Gemeinde.", bsp: "typisch 15–30 %" } },
  { g: "objekt", k: "grunderwerbsteuer", label: "Grunderwerbsteuer", einheit: "%", typ: "num",
    step: 0.1, def: 6.5,
    help: { was: "Einmalige Steuer beim Kauf. Höhe je nach Bundesland.",
      wo: "Landesrecht (3,5 %–6,5 %).", bsp: "z. B. 6,5 % in NRW" } },
  { g: "objekt", k: "notar", label: "Notar & Grundbuch", einheit: "%", typ: "num",
    step: 0.1, def: 2.0,
    help: { was: "Kosten für Notar und Grundbucheintrag.",
      wo: "Gesetzlich geregelt, meist ~1,5–2 %.", bsp: "z. B. 2,0 %" } },
  { g: "objekt", k: "makler", label: "Maklerprovision", einheit: "%", typ: "num",
    step: 0.01, def: 3.57,
    help: { was: "Provision für den Makler (Käuferanteil). 0, wenn ohne Makler gekauft wird.",
      wo: "Maklervertrag / Exposé.", bsp: "z. B. 3,57 %" } },

  // --- AfA ---
  { g: "afa", k: "afaMethode", label: "Methode", typ: "select",
    def: "linear",
    optionen: [["linear", "Linear (gleicher Betrag/Jahr)"], ["degressiv", "Degressiv (fallend)"]],
    help: { was: "Abschreibung (AfA) = jährlicher steuerlicher Wertverlust des Gebäudes, den Sie von der Miete absetzen. Linear ist der Normalfall.",
      wo: "Ergibt sich aus Baujahr/Regelung.", bsp: "meist linear" } },
  { g: "afa", k: "afaSatz", label: "AfA-Satz", einheit: "%", typ: "num",
    step: 0.1, def: 3.0,
    help: { was: "Prozentsatz des Gebäudewerts, den Sie jährlich steuerlich abschreiben.",
      wo: "Neubau i. d. R. 3 %, Bestand ab 1925 meist 2 %.", bsp: "z. B. 3,0 %" } },

  // --- Miete ---
  { g: "miete", k: "kaltmiete", label: "Kaltmiete / Monat", einheit: "€", typ: "num",
    step: 10, def: 1100,
    help: { was: "Monatliche Miete ohne Nebenkosten (Kaltmiete).",
      wo: "Mietvertrag oder Mietspiegel.", bsp: "z. B. 1.100 €" } },
  { g: "miete", k: "mietsteigerung", label: "Mietsteigerung p. a.", einheit: "%", typ: "num",
    step: 0.1, def: 1.5,
    help: { was: "Wie stark die Miete pro Jahr im Schnitt steigt.",
      wo: "Vorsichtige Schätzung.", bsp: "z. B. 1,5 %" } },
  { g: "miete", k: "leerstand", label: "Leerstand", einheit: "%", typ: "num",
    step: 0.5, def: 2,
    help: { was: "Anteil des Jahres, in dem die Wohnung im Schnitt leer steht (Mietausfall).",
      wo: "Erfahrungswert / Puffer.", bsp: "z. B. 2 %" } },

  // --- Kosten ---
  { g: "kosten", k: "verwaltung", label: "Verwaltung p. a.", einheit: "€", typ: "num",
    step: 50, def: 360,
    help: { was: "Kosten der Hausverwaltung pro Jahr (nicht auf Mieter umlegbar).",
      wo: "Angebot der Verwaltung.", bsp: "z. B. 360 €" } },
  { g: "kosten", k: "instandhaltung", label: "Instandhaltung (sofort absetzbar) p. a.", einheit: "€", typ: "num",
    step: 50, def: 800,
    help: { was: "Reparaturen, die Sie im selben Jahr steuerlich absetzen können.",
      wo: "Erfahrungswert je m².", bsp: "z. B. 800 €" } },
  { g: "kosten", k: "ruecklage", label: "Zuführung Erhaltungsrücklage p. a.", einheit: "€", typ: "num",
    step: 50, def: 600,
    help: { was: "Ihr Beitrag zur Rücklage der Eigentümergemeinschaft. Steuerlich erst absetzbar, wenn das Geld tatsächlich ausgegeben wird.",
      wo: "Wirtschaftsplan der WEG.", bsp: "z. B. 600 €" } },
  { g: "kosten", k: "kostensteigerung", label: "Kostensteigerung p. a.", einheit: "%", typ: "num",
    step: 0.1, def: 2.0,
    help: { was: "Wie stark die laufenden Kosten pro Jahr steigen (Inflation).",
      wo: "Grobe Annahme.", bsp: "z. B. 2,0 %" } },

  // --- Steuer ---
  { g: "steuer", k: "grenzsteuersatz", label: "Grenzsteuersatz", einheit: "%", typ: "num",
    step: 1, def: 42,
    help: { was: "Ihr persönlicher Steuersatz auf den zuletzt verdienten Euro. Je höher Ihr Einkommen, desto höher.",
      wo: "Steuerbescheid oder grober Richtwert.", bsp: "z. B. 42 %" } },
  { g: "steuer", k: "soli", label: "Soli & Kirchensteuer berücksichtigen", typ: "toggle",
    def: false, adv: true,
    help: { was: "Rechnet Solidaritätszuschlag und ggf. Kirchensteuer oben drauf.",
      wo: "Trifft nur auf einen Teil der Steuerzahler zu.", bsp: "meist aus" } },

  // --- Annahmen ---
  { g: "annahmen", k: "jahre", label: "Betrachtungszeitraum", einheit: "Jahre", typ: "num",
    step: 1, def: 15,
    help: { was: "Über wie viele Jahre soll gerechnet werden?",
      wo: "Ihr Anlagehorizont.", bsp: "z. B. 15 Jahre" } },
  { g: "annahmen", k: "wertsteigerung", label: "Wertsteigerung p. a.", einheit: "%", typ: "num",
    step: 0.1, def: 2.0,
    help: { was: "Erwartete jährliche Wertsteigerung der Immobilie.",
      wo: "Vorsichtige Annahme.", bsp: "z. B. 2,0 %" } },
  { g: "annahmen", k: "altRendite", label: "Alternativrendite (netto)", einheit: "%", typ: "num",
    step: 0.1, def: 4.0,
    help: { was: "Rendite NACH Steuern, die Ihr Geld anderswo bringen würde (z. B. ein ETF-Sparplan). Die zentrale Vergleichsgröße dieses Rechners.",
      wo: "Ihre realistische Erwartung.", bsp: "z. B. 4,0 %" } },
  { g: "annahmen", k: "verfuegbaresKapital", label: "Verfügbares Kapital", einheit: "€", typ: "num",
    step: 1000, def: 120000,
    help: { was: "Gesamtes Eigenkapital, das Sie einsetzen KÖNNTEN. Was nicht in die Immobilie fließt, bleibt zur Alternativrendite angelegt.",
      wo: "Ihr Vermögen für dieses Projekt.", bsp: "z. B. 120.000 €" } },
  { g: "annahmen", k: "verkaufEnde", label: "Verkauf am Ende", typ: "toggle",
    def: true,
    help: { was: "Wird die Immobilie am Ende des Zeitraums verkauft? Beeinflusst das Endvermögen (Verkaufskosten, realisierter Gewinn).",
      wo: "Ihre Strategie.", bsp: "an = verkaufen" } },
  { g: "annahmen", k: "unterdeckungszins", label: "Sollzins bei Unterdeckung", einheit: "%", typ: "num",
    step: 0.1, def: 5.0, adv: true,
    help: { was: "Zinssatz, falls der laufende Cashflow negativ ist und Sie Geld zuschießen bzw. aufnehmen müssen.",
      wo: "Konservativer Annahmewert.", bsp: "z. B. 5,0 %" } },
  { g: "annahmen", k: "veraeusserungskosten", label: "Veräußerungskosten", einheit: "€", typ: "num",
    step: 500, def: 0, adv: true,
    help: { was: "Kosten beim späteren Verkauf (z. B. Makler, Notar, Vorfälligkeit).",
      wo: "Schätzung.", bsp: "z. B. 0 €" } },
];

/* Finanzierungsfelder (für A, B und EK gemeinsam genutzt) */
const FIN_FELDER = [
  { k: "eigenkapital", label: "Eigenkapital", einheit: "€", step: 1000,
    help: { was: "Wie viel eigenes Geld in die Immobilie fließt. Der Rest wird über den Kredit finanziert.",
      wo: "Ihre Entscheidung.", bsp: "z. B. 80.000 €" } },
  { k: "sollzins", label: "Sollzins", einheit: "%", step: 0.05,
    help: { was: "Der jährliche Kreditzins der Bank.",
      wo: "Finanzierungsangebot.", bsp: "z. B. 3,60 %" } },
  { k: "tilgung", label: "Anf. Tilgung", einheit: "%", step: 0.1,
    help: { was: "Anfängliche Tilgung: Anteil des Kredits, den Sie im ersten Jahr zurückzahlen. Höher = schneller schuldenfrei.",
      wo: "Finanzierungsangebot.", bsp: "z. B. 2,0 %" } },
  { k: "zinsbindung", label: "Zinsbindung", einheit: "Jahre", step: 1,
    help: { was: "Wie lange der Zins fest vereinbart ist.",
      wo: "Finanzierungsangebot.", bsp: "z. B. 10 Jahre" } },
  { k: "anschlusszins", label: "Anschlusszins", einheit: "%", step: 0.1, adv: true,
    help: { was: "Geschätzter Zins NACH Ablauf der Zinsbindung für die Restschuld.",
      wo: "Konservative Schätzung.", bsp: "z. B. 4,5 %" } },
  { k: "finKosten", label: "Finanzierungskosten", einheit: "€", step: 100, adv: true,
    help: { was: "Einmalige Nebenkosten der Finanzierung (z. B. Schätzung, Bereitstellung).",
      wo: "Angebot der Bank.", bsp: "z. B. 0 €" } },
];

const FIN_DEFAULTS = {
  A: { eigenkapital: 80000, sollzins: 3.6, tilgung: 2.0, zinsbindung: 10, anschlusszins: 4.5, finKosten: 0 },
  B: { eigenkapital: 40000, sollzins: 3.9, tilgung: 2.0, zinsbindung: 10, anschlusszins: 4.5, finKosten: 0 },
};

const EK_DEFAULTS = { tilgung: 2.0, zinsbindung: 10, anschlusszins: 4.5, beleihungsAbschlag: 10 };
const LTV_TIERS_DEFAULT = [
  { bis: 60, zins: 3.4 }, { bis: 80, zins: 3.6 },
  { bis: 90, zins: 3.9 }, { bis: 100, zins: 4.3 },
];

/* =====================================================================
   GLOSSAR — „Begriffe einfach erklärt"
   ===================================================================== */
const GLOSSAR = [
  ["Eigenkapital (EK)", "Das eigene Geld, das Sie in den Kauf stecken. Der Rest wird über einen Kredit finanziert."],
  ["AfA (Abschreibung)", "Ein steuerlicher „Wertverlust“ des Gebäudes. Sie dürfen jedes Jahr einen Teil des Gebäudewerts von Ihren Mieteinnahmen abziehen und zahlen so weniger Steuer – obwohl kein echtes Geld abfließt."],
  ["Werbungskosten", "Alle Kosten rund um die Vermietung, die Sie steuerlich absetzen dürfen: Kreditzinsen, AfA, Verwaltung, Reparaturen."],
  ["Annuität", "Die gleichbleibende jährliche Rate an die Bank. Sie besteht aus Zins + Tilgung."],
  ["Tilgung", "Der Teil der Rate, mit dem Sie den Kredit tatsächlich zurückzahlen (die Schulden sinken)."],
  ["Grenzsteuersatz", "Der Steuersatz auf Ihren zuletzt verdienten Euro. Er entscheidet, wie viel eine Abschreibung wirklich spart."],
  ["LTV / Beleihungsauslauf", "Wie hoch der Kredit im Verhältnis zum Objektwert ist. Weniger Kredit (mehr EK) heißt oft einen günstigeren Zins."],
  ["Alternativrendite", "Was Ihr Geld bringen würde, wenn Sie es NICHT in die Immobilie, sondern z. B. in einen ETF stecken. Der Maßstab für „lohnt sich das?“."],
  ["Spekulationsfrist", "Verkaufen Sie eine vermietete Immobilie innerhalb von 10 Jahren mit Gewinn, wird dieser Gewinn versteuert. Danach ist er steuerfrei."],
  ["Kritische Alternativrendite", "Der Kipppunkt: die Alternativrendite, ab der das andere Szenario besser wäre. Liegt Ihre erwartete Rendite darüber, gewinnt das kapitalschonende Szenario."],
];

/* =====================================================================
   RENDERING DER EINGABEFELDER
   ===================================================================== */
function renderFeld(f, idPrefix = "") {
  const id = idPrefix + f.k;
  const helpId = `help-${id}`;
  const advAttr = f.adv ? ' data-adv="1"' : "";

  let control;
  if (f.typ === "select") {
    control = `<select id="${id}" class="ctl">${
      f.optionen.map(([v, t]) =>
        `<option value="${v}"${v === f.def ? " selected" : ""}>${t}</option>`).join("")}</select>`;
  } else if (f.typ === "toggle") {
    control = `<label class="switch"><input type="checkbox" id="${id}"${f.def ? " checked" : ""}>
      <span class="track" aria-hidden="true"></span></label>`;
  } else {
    control = `<div class="numwrap"><input id="${id}" type="text" inputmode="decimal"
      class="ctl num" value="${formatDefault(f.def)}" data-step="${f.step ?? 1}" autocomplete="off">${
      f.einheit ? `<span class="unit">${f.einheit}</span>` : ""}</div>`;
  }

  const helpBtn = f.help
    ? `<button type="button" class="help-btn" aria-expanded="false" aria-controls="${helpId}"
         title="Erklärung">?<span class="sr-only"> Erklärung zu ${f.label}</span></button>` : "";

  const helpPanel = f.help ? `<div class="help" id="${helpId}" role="note" hidden>
      ${f.help.was ? `<p><b>Was ist das?</b> ${f.help.was}</p>` : ""}
      ${f.help.wo ? `<p><b>Wo finde ich den Wert?</b> ${f.help.wo}</p>` : ""}
      ${f.help.bsp ? `<p class="bsp">${f.help.bsp}</p>` : ""}
    </div>` : "";

  return `<div class="field ${f.typ === "toggle" ? "field-toggle" : ""}"${advAttr}>
    <div class="field-head"><label for="${id}">${f.label}</label>${helpBtn}</div>
    <div class="field-ctl">${control}</div>
    ${helpPanel}
  </div>`;
}

function formatDefault(v) {
  if (typeof v !== "number") return v;
  return nfNum.format(v).replace(/\./g, "."); // de-DE Tausenderpunkt bleibt
}

/* Gruppierte Eingaben (Objekt, AfA, Miete, …) */
function baueEingaben() {
  const host = document.getElementById("eingaben");
  host.innerHTML = GROUPS.map((grp) => {
    const felder = FELDER.filter((f) => f.g === grp.id);
    return `<details class="group" id="grp-${grp.id}"${grp.offen ? " open" : ""}>
      <summary class="group-head">
        <span class="group-title">${grp.titel}</span>
        <span class="group-hint">${grp.hinweis}</span>
        <span class="chev" aria-hidden="true"></span>
      </summary>
      <div class="group-body">${felder.map((f) => renderFeld(f)).join("")}</div>
    </details>`;
  }).join("");
}

/* Finanzierungsspalte A/B */
function baueFinanzierung(slot, defs) {
  const feld = (f) => renderFeld({ ...f, def: defs[f.k] }, slot + "_");
  return `<div class="group-body">${FIN_FELDER.map(feld).join("")}</div>`;
}

/* EK-spezifische Eingaben (Tilgung, Zinsbindung, Abschlag, LTV-Tabelle, Slider) */
function baueEK() {
  const host = document.getElementById("ek-eingaben");
  const ekFelder = [
    { k: "tilgung", label: "Anf. Tilgung", einheit: "%", typ: "num", step: 0.1, def: EK_DEFAULTS.tilgung,
      help: FIN_FELDER.find(x=>x.k==="tilgung").help },
    { k: "zinsbindung", label: "Zinsbindung", einheit: "Jahre", typ: "num", step: 1, def: EK_DEFAULTS.zinsbindung,
      help: FIN_FELDER.find(x=>x.k==="zinsbindung").help },
    { k: "anschlusszins", label: "Anschlusszins", einheit: "%", typ: "num", step: 0.1, def: EK_DEFAULTS.anschlusszins, adv: true,
      help: FIN_FELDER.find(x=>x.k==="anschlusszins").help },
    { k: "beleihungsAbschlag", label: "Beleihungswert-Abschlag", einheit: "%", typ: "num", step: 1, def: EK_DEFAULTS.beleihungsAbschlag,
      help: { was: "Sicherheitsabschlag der Bank auf den Kaufpreis. Der so ermittelte „Beleihungswert“ bestimmt, welchem LTV-Zins Sie zugeordnet werden.",
        wo: "Bankpraxis, meist 10 %.", bsp: "z. B. 10 %" } },
  ];

  const tabelle = `<div class="ltv">
    <div class="ltv-head">
      <span>LTV → Zins</span>
      <span class="group-hint" style="margin:0">Weniger Kredit → günstigerer Zins. Werte editierbar.</span>
    </div>
    <table class="ltv-table"><thead><tr>
      <th>Beleihung bis</th><th>Sollzins</th></tr></thead>
      <tbody id="ltv-body">${LTV_TIERS_DEFAULT.map((t, i) => `<tr>
        <td><div class="numwrap tiny"><input type="text" inputmode="decimal" class="ctl num tier-bis" value="${t.bis}" data-i="${i}"><span class="unit">%</span></div></td>
        <td><div class="numwrap tiny"><input type="text" inputmode="decimal" class="ctl num tier-zins" value="${nfPct.format(t.zins)}" data-i="${i}"><span class="unit">%</span></div></td>
      </tr>`).join("")}</tbody></table>
  </div>`;

  const slider = `<div class="slider-block">
    <div class="slider-head">
      <label for="ek_slider">Eigenkapital</label>
      <output id="ek_slider_out" for="ek_slider">—</output>
    </div>
    <input type="range" id="ek_slider" min="0" max="120000" step="1000" value="60000">
    <div class="slider-scale"><span>weniger EK · mehr Kredit</span><span>mehr EK · weniger Kredit</span></div>
  </div>`;

  host.innerHTML =
    `<div class="group-body">${ekFelder.map((f) => renderFeld(f, "ek_")).join("")}</div>` +
    tabelle + slider;
}

/* =====================================================================
   KONFIGURATION AUS DEM DOM LESEN
   ===================================================================== */
function parseZahl(str) {
  if (typeof str !== "string") return Number(str) || 0;
  // de-DE: Punkt = Tausender, Komma = Dezimal
  const clean = str.replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  const n = parseFloat(clean);
  return isNaN(n) ? 0 : n;
}
const val = (id) => {
  const el = document.getElementById(id);
  if (!el) return 0;
  if (el.type === "checkbox") return el.checked;
  if (el.tagName === "SELECT") return el.value;
  return parseZahl(el.value);
};
function finConfig(slot) {
  return {
    eigenkapital: val(`${slot}_eigenkapital`),
    sollzins: val(`${slot}_sollzins`),
    tilgung: val(`${slot}_tilgung`),
    zinsbindung: val(`${slot}_zinsbindung`),
    anschlusszins: val(`${slot}_anschlusszins`),
    finKosten: val(`${slot}_finKosten`),
  };
}
function ltvTiersLesen() {
  const rows = [...document.querySelectorAll("#ltv-body tr")];
  return rows.map((r) => ({
    bis: parseZahl(r.querySelector(".tier-bis").value),
    zins: parseZahl(r.querySelector(".tier-zins").value),
  }));
}

export function leseConfig() {
  const cfg = {};
  FELDER.forEach((f) => { cfg[f.k] = f.typ === "toggle" ? val(f.k) : val(f.k); });
  cfg.A = finConfig("A");
  cfg.B = finConfig("B");
  cfg.beleihungsAbschlag = val("ek_beleihungsAbschlag");
  cfg.ek = {
    tilgung: val("ek_tilgung"),
    zinsbindung: val("ek_zinsbindung"),
    anschlusszins: val("ek_anschlusszins"),
    eigenkapital: val("ek_slider"),
    ltvTiers: ltvTiersLesen(),
  };
  return cfg;
}

/* =====================================================================
   KPI-KARTEN
   ===================================================================== */
function kpiCard({ label, wert, sub, ton, gross, subdued }) {
  const cls = ["kpi"];
  if (gross) cls.push("kpi-primary");
  if (subdued) cls.push("kpi-subdued");
  if (ton) cls.push("kpi-" + ton);
  return `<div class="${cls.join(" ")}">
    <div class="kpi-label">${label}</div>
    <div class="kpi-value">${wert}</div>
    ${sub ? `<div class="kpi-sub">${sub}</div>` : ""}
  </div>`;
}

/* =====================================================================
   KLARTEXT — Ergebnis in einem laienverständlichen Satz
   ===================================================================== */
function klartextAB(cfg, rA, rB, krit) {
  const diff = rA.endvermoegen - rB.endvermoegen;
  const sieger = diff >= 0 ? "A" : "B";
  const betrag = euro(Math.abs(diff));
  const kritTxt = krit == null
    ? "In diesem Bereich gibt es keinen Kipppunkt – ein Szenario liegt durchgängig vorn."
    : `Der Kipppunkt liegt bei rund ${pct(krit)} Alternativrendite: Erzielen Sie am Kapitalmarkt mehr, wird das kapitalschonende Szenario attraktiver.`;
  const cfMonat = rA.cashflowJ1 / 12;
  const cfTxt = cfMonat < 0
    ? `Im ersten Jahr müssen Sie in Szenario A monatlich rund ${euro(Math.abs(cfMonat))} zuschießen`
    : `Szenario A wirft im ersten Jahr rund ${euro(cfMonat)} pro Monat ab`;
  return `Nach ${nfNum.format(cfg.jahre)} Jahren steht <b>Szenario ${sieger}</b> um etwa
    <b>${betrag}</b> besser da. ${cfTxt}. ${kritTxt}`;
}

function klartextEK(cfg, ek) {
  const o = ek.optimum;
  return `Ihr Endvermögen ist am höchsten, wenn Sie rund <b>${euro(o.eigenkapital)}</b>
    Eigenkapital einsetzen (Beleihung ${pct(o.ltv)}, Zins ${pct(o.zins)}).
    Mehr Eigenkapital senkt zwar den Zins, doch das gebundene Geld fehlt für die
    Alternativrendite von ${pct(cfg.altRendite)} – deshalb gibt es ein Optimum
    und nicht einfach „so viel EK wie möglich“.`;
}

/* =====================================================================
   CHART-HELFER
   ===================================================================== */
let charts = {};
function destroyChart(id) { if (charts[id]) { charts[id].destroy(); delete charts[id]; } }

const baseScale = (c) => ({
  grid: { color: c.grid, drawTicks: false },
  border: { display: false },
  ticks: { color: c.text, font: { family: "inherit", size: 11 } },
});
const euroTick = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(1).replace(".", ",") + " Mio";
  if (a >= 1e3) return Math.round(v / 1e3) + "k";
  return nfNum.format(v);
};

function lineChart(canvasId, cfg, rA, rB, krit) {
  const c = COL();
  const labels = rA.jahre.map((y) => "J" + y);
  destroyChart(canvasId);
  const sJ = schnittJahr(rA.vermoegenSerie, rB.vermoegenSerie);

  charts[canvasId] = new Chart(document.getElementById(canvasId), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "A", data: rA.vermoegenSerie, borderColor: c.a, backgroundColor: c.a,
          borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0.25 },
        { label: "B", data: rB.vermoegenSerie, borderColor: c.b, backgroundColor: c.b,
          borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0.25 },
      ],
    },
    options: chartOpts(c, {
      yTick: euroTick,
      tooltipEuro: true,
      marker: sJ ? { x: sJ - 1, label: "Kipppunkt" } : null,
    }),
  });
}

function barChart(canvasId, rA, rB) {
  const c = COL();
  destroyChart(canvasId);
  const win = rA.endvermoegen >= rB.endvermoegen ? 0 : 1;
  charts[canvasId] = new Chart(document.getElementById(canvasId), {
    type: "bar",
    data: {
      labels: ["Szenario A", "Szenario B"],
      datasets: [{
        data: [rA.endvermoegen, rB.endvermoegen],
        backgroundColor: [
          win === 0 ? c.a : c.aSoft,
          win === 1 ? c.b : c.bSoft,
        ],
        borderRadius: 8, borderSkipped: false, barPercentage: 0.6,
      }],
    },
    options: {
      ...chartOpts(c, { yTick: euroTick, tooltipEuro: true }),
      plugins: {
        legend: { display: false },
        tooltip: tooltipCfg(c, true),
      },
    },
  });
}

function ekLineChart(canvasId, ek) {
  const c = COL();
  destroyChart(canvasId);
  const labels = ek.punkte.map((p) => p.eigenkapital);
  charts[canvasId] = new Chart(document.getElementById(canvasId), {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: "Endvermögen", data: ek.punkte.map((p) => p.endvermoegen),
        borderColor: c.a, backgroundColor: c.a, borderWidth: 2.5,
        pointRadius: 0, pointHoverRadius: 4, tension: 0.2,
      }],
    },
    options: chartOpts(c, {
      xEuro: true, yTick: euroTick, tooltipEuro: true,
      xTitle: "Eigenkapital", markerX: ek.punkte.findIndex((p) => p === ek.optimum),
      markerLabel: "Optimum",
    }),
  });
}

function ekStackChart(canvasId, ek) {
  const c = COL();
  destroyChart(canvasId);
  const labels = ek.punkte.map((p) => p.eigenkapital);
  charts[canvasId] = new Chart(document.getElementById(canvasId), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Immobilien-Eigenkapital", data: ek.punkte.map((p) => p.immoEigen),
          borderColor: c.a, backgroundColor: hexA(c.a, 0.35), fill: "origin",
          borderWidth: 1.5, pointRadius: 0, tension: 0.2 },
        { label: "Nebenportfolio", data: ek.punkte.map((p) => p.portfolio),
          borderColor: c.accent2, backgroundColor: hexA(c.accent2, 0.35), fill: "-1",
          borderWidth: 1.5, pointRadius: 0, tension: 0.2 },
      ],
    },
    options: {
      ...chartOpts(c, { xEuro: true, yTick: euroTick, tooltipEuro: true, xTitle: "Eigenkapital", stacked: true }),
      plugins: {
        legend: { display: true, labels: { color: c.text, usePointStyle: true, boxWidth: 8, font: { size: 11 } } },
        tooltip: tooltipCfg(c, true),
      },
    },
  });
}

function hexA(hex, a) {
  hex = hex.replace("#", "");
  if (hex.length === 3) hex = hex.split("").map((x) => x + x).join("");
  const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

function tooltipCfg(c, isEuro) {
  return {
    backgroundColor: cssVar("--surface"), titleColor: cssVar("--text"),
    bodyColor: cssVar("--text"), borderColor: c.grid, borderWidth: 1,
    padding: 10, cornerRadius: 8, displayColors: true, usePointStyle: true,
    callbacks: {
      label: (ctx) => ` ${ctx.dataset.label}: ${isEuro ? euro(ctx.parsed.y) : ctx.parsed.y}`,
      title: (items) => items[0].label?.toString().match(/^\d/) ? "EK " + euro(Number(items[0].label)) : items[0].label,
    },
  };
}

function chartOpts(c, o = {}) {
  const opts = {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    layout: { padding: { top: 6, right: 4, bottom: 0, left: 0 } },
    scales: {
      x: {
        ...baseScale(c),
        stacked: !!o.stacked,
        title: o.xTitle ? { display: true, text: o.xTitle, color: c.text, font: { size: 11 } } : undefined,
        ticks: {
          ...baseScale(c).ticks,
          maxRotation: 0, autoSkip: true, maxTicksLimit: 7,
          callback: o.xEuro
            ? function (v) { return euroTick(Number(this.getLabelForValue(v))); }
            : baseScale(c).ticks.callback,
        },
      },
      y: {
        ...baseScale(c),
        stacked: !!o.stacked,
        ticks: { ...baseScale(c).ticks, callback: (v) => (o.yTick ? o.yTick(v) : v) },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: tooltipCfg(c, !!o.tooltipEuro),
      marker: o.marker || (o.markerX >= 0 ? { x: o.markerX, label: o.markerLabel } : null),
    },
  };
  return opts;
}

/* Plugin: vertikale Markierungslinie (Kipppunkt / Optimum) */
const markerPlugin = {
  id: "marker",
  afterDatasetsDraw(chart, args, opts) {
    const m = chart.options.plugins.marker;
    if (!m || m.x == null) return;
    const { ctx, chartArea, scales } = chart;
    const x = scales.x.getPixelForValue(m.x);
    if (isNaN(x)) return;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = cssVar("--marker");
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, chartArea.top); ctx.lineTo(x, chartArea.bottom); ctx.stroke();
    if (m.label) {
      ctx.setLineDash([]);
      ctx.fillStyle = cssVar("--marker");
      ctx.font = "600 11px inherit";
      ctx.textAlign = x > chartArea.width * 0.7 ? "right" : "left";
      ctx.fillText(m.label, x + (x > chartArea.width * 0.7 ? -6 : 6), chartArea.top + 12);
    }
    ctx.restore();
  },
};

/* =====================================================================
   DATENTABELLE (Chart-Alternative, barrierefrei)
   ===================================================================== */
function tabelleAB(rA, rB) {
  const rows = rA.jahre.map((y, i) =>
    `<tr><td>${y}</td><td>${euro(rA.vermoegenSerie[i])}</td><td>${euro(rB.vermoegenSerie[i])}</td></tr>`).join("");
  return `<table class="data-table"><caption class="sr-only">Vermögen je Jahr, Szenario A und B</caption>
    <thead><tr><th>Jahr</th><th>Vermögen A</th><th>Vermögen B</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}
function tabelleEK(ek) {
  const step = Math.ceil(ek.punkte.length / 12);
  const rows = ek.punkte.filter((_, i) => i % step === 0).map((p) =>
    `<tr><td>${euro(p.eigenkapital)}</td><td>${pct(p.ltv)}</td><td>${pct(p.zins)}</td><td>${euro(p.endvermoegen)}</td></tr>`).join("");
  return `<table class="data-table"><caption class="sr-only">Endvermögen je Eigenkapital-Einsatz</caption>
    <thead><tr><th>Eigenkapital</th><th>LTV</th><th>Zins</th><th>Endvermögen</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

/* =====================================================================
   RENDER: A vs. B
   ===================================================================== */
export function renderAB() {
  const cfg = leseConfig();
  const rA = berechneSzenario(cfg, cfg.A);
  const rB = berechneSzenario(cfg, cfg.B);
  const krit = kritischeAltRendite(cfg);
  const diff = rA.endvermoegen - rB.endvermoegen;
  const sieger = diff >= 0 ? "A" : "B";

  // Fazit-Banner
  const fazit = document.getElementById("fazit");
  fazit.className = "fazit fazit-" + (sieger === "A" ? "a" : "b");
  fazit.innerHTML = `
    <div class="fazit-badge">${sieger === "A" ? "A" : "B"}</div>
    <div class="fazit-text">
      <div class="fazit-title">Szenario ${sieger} liegt vorn — ${euro(Math.abs(diff))} mehr Endvermögen</div>
      <div class="fazit-sub">${
        krit == null ? "Kein Kipppunkt im Bereich 0–12 %."
        : `Kipppunkt: bei ${pct(krit)} Alternativrendite gleichen sich beide aus.`}</div>
    </div>`;

  // KPIs
  document.getElementById("kpis").innerHTML =
    kpiCard({ label: "Endvermögen nach " + nfNum.format(cfg.jahre) + " J. · A",
      wert: euro(rA.endvermoegen), gross: true, ton: "a",
      sub: sieger === "A" ? "★ bestes Ergebnis" : "" }) +
    kpiCard({ label: "Endvermögen nach " + nfNum.format(cfg.jahre) + " J. · B",
      wert: euro(rB.endvermoegen), gross: true, ton: "b",
      sub: sieger === "B" ? "★ bestes Ergebnis" : "" }) +
    kpiCard({ label: "Cashflow / Monat (Jahr 1) · A", wert: euroSign(rA.cashflowJ1 / 12),
      ton: rA.cashflowJ1 >= 0 ? "pos" : "neg" }) +
    kpiCard({ label: "Cashflow / Monat (Jahr 1) · B", wert: euroSign(rB.cashflowJ1 / 12),
      ton: rB.cashflowJ1 >= 0 ? "pos" : "neg" }) +
    kpiCard({ label: "EK-Rendite p. a. · A", wert: pct(rA.ekRendite), subdued: true }) +
    kpiCard({ label: "EK-Rendite p. a. · B", wert: pct(rB.ekRendite), subdued: true }) +
    kpiCard({ label: "Kritische Alternativrendite (A ↔ B)",
      wert: krit == null ? "—" : pct(krit), subdued: true,
      sub: "Kipppunkt zwischen beiden Szenarien" });

  // Klartext
  document.getElementById("klartext-text").innerHTML = klartextAB(cfg, rA, rB, krit);

  // Charts
  lineChart("chart-line", cfg, rA, rB, krit);
  barChart("chart-bar", rA, rB);

  // Tabellen-Alternative
  document.getElementById("tab-line").innerHTML = tabelleAB(rA, rB);
}

/* =====================================================================
   RENDER: EK-Optimum
   ===================================================================== */
export function renderEK() {
  const cfg = leseConfig();

  // Slider-Grenzen an verfügbares Kapital koppeln
  const slider = document.getElementById("ek_slider");
  slider.max = String(Math.round(cfg.verfuegbaresKapital));
  if (Number(slider.value) > Number(slider.max)) slider.value = slider.max;
  document.getElementById("ek_slider_out").textContent = euro(parseZahl(slider.value));

  const ek = berechneEK(cfg);
  const gewaehlt = parseZahl(slider.value);
  // nächstgelegenen Sweep-Punkt zum Slider finden
  const punktGewaehlt = ek.punkte.reduce((best, p) =>
    Math.abs(p.eigenkapital - gewaehlt) < Math.abs(best.eigenkapital - gewaehlt) ? p : best, ek.punkte[0]);

  const fazit = document.getElementById("fazit");
  fazit.className = "fazit fazit-a";
  fazit.innerHTML = `
    <div class="fazit-badge">✓</div>
    <div class="fazit-text">
      <div class="fazit-title">EK-Optimum bei ${euro(ek.optimum.eigenkapital)} Eigenkapital</div>
      <div class="fazit-sub">Endvermögen ${euro(ek.optimum.endvermoegen)} · Beleihung ${pct(ek.optimum.ltv)} · Zins ${pct(ek.optimum.zins)}</div>
    </div>`;

  document.getElementById("kpis").innerHTML =
    kpiCard({ label: "Endvermögen bei gewähltem EK", wert: euro(punktGewaehlt.endvermoegen), gross: true, ton: "a",
      sub: `EK ${euro(gewaehlt)} · Zins ${pct(punktGewaehlt.zins)}` }) +
    kpiCard({ label: "Endvermögen im Optimum", wert: euro(ek.optimum.endvermoegen), gross: true, ton: "pos",
      sub: `★ bei ${euro(ek.optimum.eigenkapital)} EK` }) +
    kpiCard({ label: "Differenz zum Optimum",
      wert: euroSign(punktGewaehlt.endvermoegen - ek.optimum.endvermoegen),
      ton: punktGewaehlt === ek.optimum ? "pos" : "neg" }) +
    kpiCard({ label: "Beleihung (LTV) gewählt", wert: pct(punktGewaehlt.ltv), subdued: true }) +
    kpiCard({ label: "Beleihungswert der Bank", wert: euro(ek.beleihungswert), subdued: true,
      sub: `Kaufpreis abz. ${pct(cfg.beleihungsAbschlag)}` });

  document.getElementById("klartext-text").innerHTML = klartextEK(cfg, ek);

  ekLineChart("chart-line", ek);
  ekStackChart("chart-bar", ek);
  document.getElementById("tab-line").innerHTML = tabelleEK(ek);

  // Marker-Position im Linien-Chart am gewählten EK ergänzen
  const idx = ek.punkte.indexOf(punktGewaehlt);
  if (charts["chart-line"]) {
    charts["chart-line"].options.plugins.marker = { x: idx, label: "gewählt" };
    charts["chart-line"].update("none");
  }
}

/* =====================================================================
   MODE / TITEL DER CHART-KARTEN
   ===================================================================== */
let MODE = "ab";
export function getMode() { return MODE; }

function setChartTitles() {
  const t1 = document.getElementById("chart-line-title");
  const t2 = document.getElementById("chart-bar-title");
  if (MODE === "ab") {
    t1.textContent = "Vermögensverlauf A vs. B";
    t2.textContent = "Endvermögen im Vergleich";
    document.getElementById("tab-line-summary").textContent = "Datentabelle: Vermögen je Jahr";
  } else {
    t1.textContent = "Endvermögen über das Eigenkapital";
    t2.textContent = "Aufteilung: Immobilie vs. Portfolio";
    document.getElementById("tab-line-summary").textContent = "Datentabelle: Endvermögen je Eigenkapital";
  }
}

export function rechne() {
  if (MODE === "ab") renderAB(); else renderEK();
}

/* =====================================================================
   INITIALISIERUNG / EVENTS
   ===================================================================== */
function baueGlossar() {
  document.getElementById("glossar-body").innerHTML =
    GLOSSAR.map(([t, d]) => `<div class="gloss-item"><dt>${t}</dt><dd>${d}</dd></div>`).join("");
}

/* Hilfetext-Buttons (Delegation) */
function verdrahteHilfe(root) {
  root.addEventListener("click", (e) => {
    const btn = e.target.closest(".help-btn");
    if (!btn) return;
    e.preventDefault();
    const panel = document.getElementById(btn.getAttribute("aria-controls"));
    const open = btn.getAttribute("aria-expanded") === "true";
    btn.setAttribute("aria-expanded", String(!open));
    if (panel) panel.hidden = open;
  });
}

/* Zahleneingabe: bei Fokus roh, bei Verlassen de-DE formatieren */
function verdrahteZahlen(root) {
  root.addEventListener("focusin", (e) => {
    const el = e.target;
    if (el.classList?.contains("num")) {
      el.dataset.raw = el.value;
      el.value = el.value.replace(/\./g, "").replace(/\s/g, "");
    }
  });
  root.addEventListener("focusout", (e) => {
    const el = e.target;
    if (el.classList?.contains("num")) {
      const n = parseZahl(el.value);
      const step = parseFloat(el.dataset.step || "1");
      el.value = step < 1 ? nfPct.format(n) : nfNum.format(n);
    }
  });
  // live neu rechnen
  root.addEventListener("input", () => scheduleRechne());
  root.addEventListener("change", () => scheduleRechne());
}

let raf = 0;
function scheduleRechne() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => rechne());
}

function verdrahteModus() {
  const seg = document.getElementById("mode-toggle");
  seg.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mode]");
    if (!btn) return;
    MODE = btn.dataset.mode;
    seg.querySelectorAll("[data-mode]").forEach((b) => {
      const on = b === btn;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    document.body.dataset.mode = MODE;
    setChartTitles();
    rechne();
  });
}

function verdrahteErweitert() {
  const t = document.getElementById("adv-toggle");
  const apply = () => document.body.classList.toggle("show-adv", t.checked);
  t.addEventListener("change", apply);
  apply();
}

function verdrahteSlider() {
  const s = document.getElementById("ek_slider");
  s.addEventListener("input", () => {
    document.getElementById("ek_slider_out").textContent = euro(parseZahl(s.value));
  });
}

/* Dark/Light-Wechsel: Charts mit neuen CSS-Farben neu zeichnen */
function verdrahteFarbschema() {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener?.("change", () => rechne());
}

export function init() {
  Chart.register(markerPlugin);
  Chart.defaults.font.family =
    getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  Chart.defaults.font.size = 12;

  baueEingaben();
  document.getElementById("fin-a").innerHTML = baueFinanzierung("A", FIN_DEFAULTS.A);
  document.getElementById("fin-b").innerHTML = baueFinanzierung("B", FIN_DEFAULTS.B);
  baueEK();
  baueGlossar();
  setChartTitles();

  const app = document.getElementById("app");
  verdrahteHilfe(app);
  verdrahteZahlen(app);
  verdrahteModus();
  verdrahteErweitert();
  verdrahteSlider();
  verdrahteFarbschema();

  document.body.dataset.mode = MODE;
  rechne();
}

document.addEventListener("DOMContentLoaded", init);
