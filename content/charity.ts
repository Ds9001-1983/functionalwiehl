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
