/**
 * Tarife und Extras wörtlich von der Live-Startseite (#preise, Stand 27.10.2026). Preise pro Monat.
 * Ab dem 01.01.2027 ersetzt das Abo über 18 Monate das über 24 Monate (Mail des Studios vom 23.12.2026).
 * Ohne Imports, damit die Specs die Datei direkt laden können.
 */
export type Tarif = {
  id: string;
  name: string;
  preis: string;
  einheit: "pro Monat";
  laufzeit: string;
  zusatz: string[];
};

/** Fußzeile jeder Preiskarte, live in Großbuchstaben (per CSS, damit Screenreader nicht buchstabieren) */
export const STARTGEBUEHR_HINWEIS = "Startgebühr 79,00 Euro einmalig";

const GETRAENKEFLAT_ZUBUCHBAR = "Getränkeflat zubuchbar (8,70 € / Monat)";
const GETRAENKEFLAT_INKLUSIVE = "inkl. Getränkeflatrate";

/** Umschaltung in deutscher Zeit (Januar = MEZ, UTC+1) */
export const PREISE_2027_AB_ISO = "2027-01-01T00:00:00+01:00";

/** bis 31.12.2026 */
const TARIF_24_MONATE: Tarif = {
  id: "24-monate",
  name: "24 Monate",
  preis: "39,90 €",
  einheit: "pro Monat",
  laufzeit: "24 Monate Laufzeit",
  zusatz: [GETRAENKEFLAT_ZUBUCHBAR],
};

/** ab 01.01.2027 */
const TARIF_18_MONATE: Tarif = {
  id: "18-monate",
  name: "18 Monate",
  preis: "42,00 €",
  einheit: "pro Monat",
  laufzeit: "18 Monate Laufzeit",
  zusatz: [GETRAENKEFLAT_INKLUSIVE],
};

const tarife = (abo: Tarif): Tarif[] => [
  {
    id: "monatlich",
    name: "Monatlich",
    preis: "59,00 €",
    einheit: "pro Monat",
    laufzeit: "monatlich kündbar",
    zusatz: [GETRAENKEFLAT_ZUBUCHBAR],
  },
  {
    id: "12-monate",
    name: "12 Monate",
    preis: "45,00 €",
    einheit: "pro Monat",
    laufzeit: "12 Monate Laufzeit",
    zusatz: [GETRAENKEFLAT_ZUBUCHBAR],
  },
  abo,
  {
    id: "studenten",
    // weiches Trennzeichen wie live (&shy;), sonst bricht das Wort in schmalen Karten hart um
    name: "Studenten­abo",
    preis: "37,00 €",
    einheit: "pro Monat",
    laufzeit: "12 Monate Laufzeit",
    zusatz: [GETRAENKEFLAT_INKLUSIVE, "nur mit Nachweis"],
  },
];

export const EXTRAS_TITEL = "Einmalig & Extras";
export const EXTRAS_UNTERTITEL = "Ohne Vertrag trainieren oder dein Abo ergänzen";

export type Extra = { name: string; hinweis?: string; preis: string };

const extras = (getraenkeflatHinweis: string): Extra[] => [
  { name: "Startgebühr", hinweis: "einmalig, für alle Abos", preis: "79,00 €" },
  { name: "Chip-Kaution", preis: "20,00 €" },
  { name: "Getränkeflat", hinweis: getraenkeflatHinweis, preis: "8,70 € / Monat" },
  { name: "Tageskarte", hinweis: "zzgl. 20 € Chip-Kaution", preis: "8,00 €" },
  { name: "10er-Karte", hinweis: "zzgl. 20 € Chip-Kaution", preis: "80,00 €" },
];

/** Tarife und Extras, die zum Zeitpunkt `jetzt` gelten */
export function preiseAm(jetzt: Date): { tarife: Tarif[]; extras: Extra[] } {
  return jetzt.getTime() >= Date.parse(PREISE_2027_AB_ISO)
    ? {
        tarife: tarife(TARIF_18_MONATE),
        extras: extras("zubuchbar, bei 18 Monaten und Studentenabo inklusive"),
      }
    : { tarife: tarife(TARIF_24_MONATE), extras: extras("zu jedem Abo zubuchbar") };
}

/** Button unter den Extras → WhatsApp ohne vorausgefüllten Text */
export const FRAGEN_LABEL = "Hast du Fragen? Stelle sie per WhatsApp.";
