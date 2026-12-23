/* =====================================================================
   calc.js — Rechenkern (DEMO)
   ---------------------------------------------------------------------
   Reiner, framework-freier Rechenkern. Enthält KEINE DOM-Logik.
   In der echten Anwendung wird diese Datei durch die vorhandene
   Engine ersetzt — die exportierten Signaturen bleiben identisch:

       berechneSzenario(cfg, fin) -> { serien..., summary }
       berechneEK(cfg)            -> { punkte, optimum, ... }
       kritischeAltRendite(cfg)   -> number (%/a)

   Die Zahlen sind bewusst plausibel, aber vereinfacht (Demo).
   ===================================================================== */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pow = (base, exp) => Math.pow(base, exp);

/* ---- Einmalkosten & Abschreibungsbasis -------------------------------- */
function kaufKennzahlen(cfg) {
  const nebenkostenSatz =
    (cfg.grunderwerbsteuer + cfg.notar + cfg.makler) / 100;
  const kaufNK = cfg.kaufpreis * nebenkostenSatz;
  const gesamtInvest = cfg.kaufpreis + kaufNK;

  // Boden schreibt sich nicht ab — nur Gebäudeanteil (inkl. anteiliger NK)
  const gebaeudeQuote = 1 - cfg.grundstuecksanteil / 100;
  const afaBasis = (cfg.kaufpreis + kaufNK) * gebaeudeQuote;

  return { nebenkostenSatz, kaufNK, gesamtInvest, gebaeudeQuote, afaBasis };
}

/* ---- AfA (linear oder degressiv/fallend) ------------------------------ */
function afaFuerJahr(cfg, afaBasis, restbuchwert, jahr) {
  if (cfg.afaMethode === "degressiv") {
    // fallende Abschreibung auf den Restbuchwert
    return restbuchwert * (cfg.afaSatz / 100);
  }
  // linear
  return afaBasis * (cfg.afaSatz / 100);
}

/* ---- Steuerfaktor (Grenzsteuersatz ggf. + Soli/Kirche) ---------------- */
function steuerFaktor(cfg) {
  let f = cfg.grenzsteuersatz / 100;
  if (cfg.soli) f *= 1.08; // grob: Soli + ggf. Kirchensteuer
  return f;
}

/* =====================================================================
   Ein Finanzierungsszenario über N Jahre durchrechnen
   ===================================================================== */
export function berechneSzenario(cfg, fin) {
  const k = kaufKennzahlen(cfg);
  const N = Math.max(1, Math.round(cfg.jahre));
  const stf = steuerFaktor(cfg);

  const darlehen = Math.max(0, k.gesamtInvest - fin.eigenkapital);
  let restschuld = darlehen;
  let annuitaet = darlehen * (fin.sollzins + fin.tilgung) / 100;

  // Nebenvermögen: nicht in die Immobilie geflossenes Kapital
  let portfolio =
    Math.max(0, cfg.verfuegbaresKapital - fin.eigenkapital - fin.finKosten);

  let restbuchwert = k.afaBasis;

  const jahre = [];
  const vermoegenSerie = [];      // Gesamtvermögen je Jahr (Immo-Eigenkapital + Portfolio)
  const immoEigenSerie = [];      // nur Immobilien-Eigenkapital
  const portfolioSerie = [];      // nur Nebenportfolio
  const cashflowSerie = [];       // Cashflow nach Steuer je Jahr

  let cashflowJ1 = 0;

  for (let y = 1; y <= N; y++) {
    // Zinsanpassung nach Zinsbindung
    if (y === fin.zinsbindung + 1) {
      annuitaet = restschuld * (fin.anschlusszins + fin.tilgung) / 100;
    }
    const aktZins = y <= fin.zinsbindung ? fin.sollzins : fin.anschlusszins;

    const zinsen = restschuld * (aktZins / 100);
    const tilgungJahr = clamp(annuitaet - zinsen, 0, restschuld);

    // Einnahmen / Kosten mit jährlicher Steigerung
    const miete =
      cfg.kaltmiete * 12 * (1 - cfg.leerstand / 100) *
      pow(1 + cfg.mietsteigerung / 100, y - 1);

    const inflFaktor = pow(1 + cfg.kostensteigerung / 100, y - 1);
    const verwaltung = cfg.verwaltung * inflFaktor;
    const instandhaltung = cfg.instandhaltung * inflFaktor;
    const ruecklage = cfg.ruecklage * inflFaktor;

    const afa = afaFuerJahr(cfg, k.afaBasis, restbuchwert, y);
    restbuchwert = Math.max(0, restbuchwert - afa);

    // steuerliches Ergebnis: Erhaltungsrücklage erst absetzbar bei Verwendung
    const werbungskosten = zinsen + afa + verwaltung + instandhaltung;
    const steuerErgebnis = miete - werbungskosten;
    const steuer = steuerErgebnis * stf; // negativ = Steuererstattung

    const cashflowVorSteuer =
      miete - verwaltung - instandhaltung - ruecklage - annuitaet;
    const cashflowNachSteuer = cashflowVorSteuer - steuer;

    if (y === 1) cashflowJ1 = cashflowNachSteuer;

    // Nebenportfolio fortschreiben
    const r = portfolio >= 0 ? cfg.altRendite : cfg.unterdeckungszins;
    portfolio = portfolio * (1 + r / 100) + cashflowNachSteuer;

    restschuld = Math.max(0, restschuld - tilgungJahr);

    // Immobilienwert & Eigenkapital
    const immoWert = cfg.kaufpreis * pow(1 + cfg.wertsteigerung / 100, y);
    const immoEigen = immoWert - restschuld;
    const vermoegen = immoEigen + portfolio;

    jahre.push(y);
    cashflowSerie.push(cashflowNachSteuer);
    immoEigenSerie.push(immoEigen);
    portfolioSerie.push(portfolio);
    vermoegenSerie.push(vermoegen);
  }

  // Endvermögen (mit/ohne Verkauf)
  const immoWertEnde = cfg.kaufpreis * pow(1 + cfg.wertsteigerung / 100, N);
  let immoEigenEnde = immoWertEnde - restschuld;
  if (cfg.verkaufEnde) immoEigenEnde -= cfg.veraeusserungskosten;
  const endvermoegen = immoEigenEnde + portfolio;

  // EK-Rendite p.a. (vereinfachte annualisierte Rendite auf das Eigenkapital)
  const ekEinsatz = Math.max(1, fin.eigenkapital + fin.finKosten);
  const ekRendite = (pow(Math.max(0.0001, endvermoegen / cfg.verfuegbaresKapital), 1 / N) - 1) * 100;

  return {
    darlehen,
    jahre,
    vermoegenSerie,
    immoEigenSerie,
    portfolioSerie,
    cashflowSerie,
    cashflowJ1,          // €/Jahr — /12 ergibt €/Monat
    endvermoegen,
    ekRendite,
    restschuldEnde: restschuld,
    immoWertEnde,
  };
}

/* =====================================================================
   Kritische Alternativrendite A ↔ B
   Alt-Rendite, bei der A und B dasselbe Endvermögen liefern.
   ===================================================================== */
export function kritischeAltRendite(cfg) {
  const f = (r) => {
    const c = { ...cfg, altRendite: r };
    return berechneSzenario(c, cfg.A).endvermoegen -
           berechneSzenario(c, cfg.B).endvermoegen;
  };
  let lo = 0, hi = 12, dLo = f(lo), dHi = f(hi);
  if (dLo === 0) return lo;
  if (Math.sign(dLo) === Math.sign(dHi)) return null; // kein Schnittpunkt im Bereich
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const dMid = f(mid);
    if (Math.sign(dMid) === Math.sign(dLo)) { lo = mid; dLo = dMid; }
    else { hi = mid; }
  }
  return (lo + hi) / 2;
}

/* Jahr, in dem sich die Vermögenskurven A/B schneiden (für Marker) */
export function schnittJahr(serA, serB) {
  for (let i = 1; i < serA.length; i++) {
    const d0 = serA[i - 1] - serB[i - 1];
    const d1 = serA[i] - serB[i];
    if (d0 === 0) return i; // 1-basiert
    if (Math.sign(d0) !== Math.sign(d1)) return i + 1;
  }
  return null;
}

/* =====================================================================
   EK-Optimum — Eigenkapital-Sweep
   ===================================================================== */
function zinsAusTiers(ltvProzent, tiers) {
  const sorted = [...tiers].sort((a, b) => a.bis - b.bis);
  for (const t of sorted) if (ltvProzent <= t.bis) return t.zins;
  return sorted[sorted.length - 1].zins;
}

export function berechneEK(cfg) {
  const k = kaufKennzahlen(cfg);
  const beleihungswert = cfg.kaufpreis * (1 - cfg.beleihungsAbschlag / 100);

  const eMax = Math.min(cfg.verfuegbaresKapital, k.gesamtInvest);
  const eMin = Math.max(0, k.gesamtInvest - beleihungswert); // 100%-Beleihung als Untergrenze
  const steps = 40;

  const punkte = [];
  for (let i = 0; i <= steps; i++) {
    const e = eMin + (eMax - eMin) * (i / steps);
    const darlehen = Math.max(0, k.gesamtInvest - e);
    const ltv = beleihungswert > 0 ? (darlehen / beleihungswert) * 100 : 0;
    const zins = zinsAusTiers(ltv, cfg.ek.ltvTiers);

    const fin = {
      eigenkapital: e,
      sollzins: zins,
      tilgung: cfg.ek.tilgung,
      zinsbindung: cfg.ek.zinsbindung,
      anschlusszins: cfg.ek.anschlusszins,
      finKosten: 0,
    };
    const s = berechneSzenario(cfg, fin);
    punkte.push({
      eigenkapital: e,
      ltv,
      zins,
      endvermoegen: s.endvermoegen,
      immoEigen: s.immoEigenSerie[s.immoEigenSerie.length - 1],
      portfolio: s.portfolioSerie[s.portfolioSerie.length - 1],
    });
  }

  let optimum = punkte[0];
  for (const p of punkte) if (p.endvermoegen > optimum.endvermoegen) optimum = p;

  return { punkte, optimum, eMin, eMax, beleihungswert };
}
