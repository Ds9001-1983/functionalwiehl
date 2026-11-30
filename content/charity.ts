/**
 * 24-Stunden-Charity-Challenge 05./06.12.2026 zugunsten von Lebensfarben Oberberg.
 * Eventdaten geben wir vor (Dennis, 30.11.2026): Start, 24 Stunden-Slots, 2 Räder, 2 Laufbänder.
 * Ohne Imports, damit lib/charity/rechnen.ts und die Unit-Specs die Datei direkt laden können.
 */

export const CHARITY = {
  /** Start in deutscher Zeit (Dezember = MEZ, UTC+1) */
  startIso: "2026-12-05T12:00:00+01:00",
  /** volle Stunde des Starts in deutscher Zeit, für die Slot-Beschriftung */
  startStunde: 12,
  stunden: 24,
  titel: "Gemeinsam Gutes bewegen",
  untertitel: "24-Stunden-Charity-Challenge",
  zugunsten: "Lebensfarben Oberberg",
  zeitraum: "Sa 05.12., 12 Uhr – So 06.12., 12 Uhr",
  tage: ["Sa 05.12.", "So 06.12."],
} as const;

export type GeraeteTyp = "rad" | "laufband";

export const GERAETE = [
  { id: "rad1", name: "Fahrrad 1", typ: "rad" },
  { id: "rad2", name: "Fahrrad 2", typ: "rad" },
  { id: "lauf1", name: "Laufband 1", typ: "laufband" },
  { id: "lauf2", name: "Laufband 2", typ: "laufband" },
] as const satisfies readonly { id: string; name: string; typ: GeraeteTyp }[];

export type GeraetId = (typeof GERAETE)[number]["id"];

/**
 * Analoges Glücksrad im Studio (Dennis, 30.11.2026): Nach dem Lauf wird gedreht, das Studio wählt das Feld am Tablet.
 * Es wirkt nur auf die Spende, die Wand zeigt weiter echte km.
 *   faktor: Spende des eigenen Laufs (km × €/km) × wert
 *   bonus:  + wert € für den eigenen Lauf
 *   slot:   + wert € für jeden Lauf derselben Stunde aus der Gruppe (auch den eigenen)
 * Reihenfolge = Reihenfolge der Tasten am Tablet.
 */
export const GLUECKSRAD = [
  { id: "km-x2", text: "Deine km × 2", art: "faktor", wert: 2 },
  { id: "km-x3", text: "Deine km × 3", art: "faktor", wert: 3 },
  { id: "trost-1", text: "Trostpreis +1\u00a0€", art: "bonus", wert: 1 },
  { id: "einsatz-2", text: "Für deinen Einsatz +2\u00a0€", art: "bonus", wert: 2 },
  { id: "einsatz-3", text: "Für deinen Einsatz +3\u00a0€", art: "bonus", wert: 3 },
  { id: "einsatz-4", text: "Für deinen Einsatz +4\u00a0€", art: "bonus", wert: 4 },
  { id: "einsatz-5", text: "Für deinen Einsatz +5\u00a0€", art: "bonus", wert: 5 },
  { id: "laeufer-3", text: "Alle Läufer im Slot +3\u00a0€", art: "slot", wert: 3, gruppe: "laufband" },
  { id: "radfahrer-2", text: "Alle Radfahrer im Slot +2\u00a0€", art: "slot", wert: 2, gruppe: "rad" },
  { id: "team-2", text: "Teambonus: alle im Slot +2\u00a0€", art: "slot", wert: 2, gruppe: "alle" },
] as const satisfies readonly (
  | { id: string; text: string; art: "faktor" | "bonus"; wert: number }
  | { id: string; text: string; art: "slot"; wert: number; gruppe: GeraeteTyp | "alle" }
)[];

export type GluecksradFeld = (typeof GLUECKSRAD)[number];
export type GluecksradId = GluecksradFeld["id"];
