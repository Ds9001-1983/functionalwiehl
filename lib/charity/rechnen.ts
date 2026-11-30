import {
  CHARITY,
  GERAETE,
  GLUECKSRAD,
  type GeraetId,
  type GeraeteTyp,
  type GluecksradFeld,
  type GluecksradId,
} from "../../content/charity";

/**
 * Reine Funktionen der Charity-Challenge: Slots, Eingabeprüfung, Summen, Formatierung.
 * Läuft im Browser (Tablet, Wand) und auf dem Server (Routen) gleich.
 * Relative Importe statt "@/", damit tests/charity-unit.spec.ts das Modul direkt laden kann.
 */

export type Lauf = {
  id: string;
  geraet: GeraetId;
  /** 0 = erste Stunde ab Start (05.12., 12–13 Uhr) … 23 = letzte (06.12., 11–12 Uhr) */
  slot: number;
  name: string;
  km: number;
  /** Feld vom Glücksrad; fehlt = nicht gedreht (auch Läufe von vor dem Glücksrad) */
  gluecksrad?: GluecksradId;
  erstellt: string;
  geaendert?: string;
};

export type Einstellungen = { euroProKmRad: number; euroProKmLaufband: number };

export type Aenderung = { art: "neu" | "geaendert" | "geloescht" | "zurueckgesetzt"; lauf?: Lauf; zeit: string };

/** Antwort von GET /api/charity/stand/ */
export type StandAntwort =
  | { unveraendert: true; version: number; serverZeit: number }
  | {
      unveraendert?: false;
      version: number;
      serverZeit: number;
      laeufe: Lauf[];
      einstellungen: Einstellungen;
      letzter: Aenderung | null;
    };

export const STANDARD_EINSTELLUNGEN: Einstellungen = { euroProKmRad: 0, euroProKmLaufband: 0 };

const STUNDE_MS = 3_600_000;
export const START_MS = Date.parse(CHARITY.startIso);
export const ENDE_MS = START_MS + CHARITY.stunden * STUNDE_MS;
export const SLOTS: readonly number[] = Array.from({ length: CHARITY.stunden }, (_, i) => i);
export const GERAETE_IDS: readonly GeraetId[] = GERAETE.map((g) => g.id);

export const MAX_KM = 99.99;
export const MAX_NAME = 40;
/** Ab dieser Geschwindigkeit fragt das Tablet nach („Wirklich …?“), blockiert aber nicht */
export const PLAUSIBEL_KMH: Record<GeraeteTyp, number> = { rad: 45, laufband: 20 };

export function istGeraet(wert: unknown): wert is GeraetId {
  return typeof wert === "string" && (GERAETE_IDS as readonly string[]).includes(wert);
}

export function geraet(id: GeraetId) {
  return GERAETE.find((g) => g.id === id) ?? GERAETE[0];
}

export const GLUECKSRAD_IDS: readonly GluecksradId[] = GLUECKSRAD.map((f) => f.id);

export function istGluecksrad(wert: unknown): wert is GluecksradId {
  return typeof wert === "string" && (GLUECKSRAD_IDS as readonly string[]).includes(wert);
}

export function gluecksradFeld(id: GluecksradId | undefined): GluecksradFeld | null {
  return GLUECKSRAD.find((f) => f.id === id) ?? null;
}

/** Gilt ein „… im Slot“-Feld für einen Lauf auf diesem Gerätetyp? */
export function slotFeldGilt(feld: GluecksradFeld, typ: GeraeteTyp): boolean {
  return feld.art === "slot" && (feld.gruppe === "alle" || feld.gruppe === typ);
}

export function istSlot(wert: unknown): wert is number {
  return typeof wert === "number" && Number.isInteger(wert) && wert >= 0 && wert < CHARITY.stunden;
}

/** „12–13 Uhr“ … „23–24 Uhr“, „00–01 Uhr“ … „11–12 Uhr“, immer zweistellig (Dennis, 30.11.) */
export function slotUhrzeit(slot: number): string {
  const von = (CHARITY.startStunde + slot) % 24;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(von)}–${p(von + 1)} Uhr`;
}

/** Tag des Slots: „Sa 05.12.“ oder „So 06.12.“ */
export function slotTag(slot: number): string {
  return CHARITY.startStunde + slot < 24 ? CHARITY.tage[0] : CHARITY.tage[1];
}

export function slotLabel(slot: number): string {
  return `${slotTag(slot)} · ${slotUhrzeit(slot)}`;
}

/** Laufender Slot (kann vor dem Start < 0 und nach dem Ende ≥ 24 sein) */
export function aktuellerSlot(jetztMs: number): number {
  return Math.floor((jetztMs - START_MS) / STUNDE_MS);
}

/**
 * Vorauswahl am Tablet: Bis 20 Minuten nach der vollen Stunde der eben beendete Slot
 * (der Lauf von 12–13 Uhr wird um 13:05 eingetragen), sonst der laufende.
 * Vor dem Start der erste, nach dem Ende der letzte Slot.
 */
export function vorauswahlSlot(jetztMs: number): number {
  if (jetztMs < START_MS) return 0;
  if (jetztMs >= ENDE_MS) return CHARITY.stunden - 1;
  const slot = aktuellerSlot(jetztMs);
  const minuten = ((jetztMs - START_MS) % STUNDE_MS) / 60_000;
  return minuten < 20 && slot > 0 ? slot - 1 : slot;
}

/** Wählbare Slots: vor dem Start alle (Probe), während des Events keine künftigen. */
export function erlaubteSlots(jetztMs: number): number[] {
  if (jetztMs < START_MS || jetztMs >= ENDE_MS) return [...SLOTS];
  return SLOTS.filter((s) => s <= aktuellerSlot(jetztMs));
}

/** „12,4“, „12.4“, „ 12 “ → Zahl mit höchstens 2 Nachkommastellen; sonst null */
export function parseKm(eingabe: unknown): number | null {
  let wert: number;
  if (typeof eingabe === "number") {
    wert = eingabe;
  } else if (typeof eingabe === "string") {
    const text = eingabe.trim().replace(",", ".");
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(text)) return null;
    wert = Number(text);
  } else {
    return null;
  }
  if (!Number.isFinite(wert)) return null;
  wert = Math.round(wert * 100) / 100;
  return wert > 0 && wert <= MAX_KM ? wert : null;
}

/** Name wie auf der Papierliste („Tobi M.“): getrimmt, ohne Steuerzeichen, 1–40 Zeichen */
export function pruefeName(eingabe: unknown): string | null {
  if (typeof eingabe !== "string") return null;
  const name = eingabe.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= MAX_NAME ? name : null;
}

/** €/km: 0 bis 100, höchstens 2 Nachkommastellen */
export function parseEuro(eingabe: unknown): number | null {
  const text = typeof eingabe === "number" ? String(eingabe) : typeof eingabe === "string" ? eingabe.trim().replace(",", ".") : "";
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
  const wert = Number(text);
  return wert >= 0 && wert <= 100 ? wert : null;
}

export type LaufEingabe = { geraet: GeraetId; slot: number; name: string; km: number; gluecksrad?: GluecksradId };

/**
 * Prüft einen Lauf aus Formular oder API; Slot muss zum Zeitpunkt wählbar sein.
 * gluecksrad: fehlt, null oder "" = nicht gedreht; eine unbekannte id ist ein Fehler.
 */
export function pruefeLauf(
  eingabe: Record<string, unknown>,
  jetztMs: number
): { ok: true; lauf: LaufEingabe } | { ok: false; fehler: "geraet" | "slot" | "name" | "km" | "gluecksrad" } {
  if (!istGeraet(eingabe.geraet)) return { ok: false, fehler: "geraet" };
  if (!istSlot(eingabe.slot) || !erlaubteSlots(jetztMs).includes(eingabe.slot)) return { ok: false, fehler: "slot" };
  const name = pruefeName(eingabe.name);
  if (!name) return { ok: false, fehler: "name" };
  const km = parseKm(eingabe.km);
  if (km === null) return { ok: false, fehler: "km" };
  const rad = eingabe.gluecksrad;
  if (rad !== undefined && rad !== null && rad !== "" && !istGluecksrad(rad)) return { ok: false, fehler: "gluecksrad" };
  return {
    ok: true,
    lauf: { geraet: eingabe.geraet, slot: eingabe.slot, name, km, ...(istGluecksrad(rad) ? { gluecksrad: rad } : {}) },
  };
}

export function plausibel(geraetId: GeraetId, km: number): boolean {
  return km <= PLAUSIBEL_KMH[geraet(geraetId).typ];
}

/** Spende eines Laufs: basis × faktor + bonus + slotBonus = gesamt (alles in €, auf Cent) */
export type LaufSpende = {
  /** km × €/km des Gerätetyps */
  basis: number;
  /** km × 2 / × 3 vom Glücksrad, sonst 1 */
  faktor: number;
  /** eigener Euro-Bonus vom Glücksrad (Trostpreis, Einsatz) */
  bonus: number;
  /** Euro aus „… im Slot“-Feldern derselben Stunde (eigene und die der anderen) */
  slotBonus: number;
  gesamt: number;
};

export type Summen = {
  kmGesamt: number;
  kmRad: number;
  kmLaufband: number;
  /** exakt auf Cent, inklusive Glücksrad */
  euro: number;
  /** Anteil des Glücksrads an euro */
  euroGluecksrad: number;
  proGeraet: Record<GeraetId, number>;
  /** Läufe je „geraet:slot“, in Eingabereihenfolge */
  proZelle: Record<string, Lauf[]>;
  /** Spende je Lauf-id */
  proLauf: Record<string, LaufSpende>;
  anzahl: number;
};

const runde2 = (n: number) => Math.round(n * 100) / 100;
/**
 * Geld in Zehntausendstel Euro als ganze Zahl: km und €/km haben je höchstens 2 Nachkommastellen,
 * ihr Produkt also höchstens 4. So bleibt die Summe exakt und wird erst am Ende auf Cent gerundet.
 */
const ZT = 10_000;
const hundertstel = (n: number) => Math.round(n * 100);
const ztAufCent = (zt: number) => Math.round(zt / 100) / 100;

export function zelle(geraetId: GeraetId, slot: number): string {
  return `${geraetId}:${slot}`;
}

export function berechne(laeufe: readonly Lauf[], einstellungen: Einstellungen): Summen {
  const proGeraet = Object.fromEntries(GERAETE_IDS.map((id) => [id, 0])) as Record<GeraetId, number>;
  const proZelle: Record<string, Lauf[]> = {};
  const proLauf: Record<string, LaufSpende> = {};
  let kmRad = 0;
  let kmLaufband = 0;
  const sortiert = [...laeufe].sort((a, b) => a.erstellt.localeCompare(b.erstellt));

  // „… im Slot“-Felder je Stunde und Gerätetyp aufsummieren (gilt auch für später eingetragene Läufe)
  const slotBoni = new Map<number, Record<GeraeteTyp, number>>();
  for (const lauf of sortiert) {
    const feld = gluecksradFeld(lauf.gluecksrad);
    if (feld?.art !== "slot") continue;
    const boni = slotBoni.get(lauf.slot) ?? { rad: 0, laufband: 0 };
    if (slotFeldGilt(feld, "rad")) boni.rad += feld.wert;
    if (slotFeldGilt(feld, "laufband")) boni.laufband += feld.wert;
    slotBoni.set(lauf.slot, boni);
  }

  let euroZt = 0;
  let basisZt = 0;
  for (const lauf of sortiert) {
    const typ = geraet(lauf.geraet).typ;
    proGeraet[lauf.geraet] += lauf.km;
    if (typ === "rad") kmRad += lauf.km;
    else kmLaufband += lauf.km;
    (proZelle[zelle(lauf.geraet, lauf.slot)] ??= []).push(lauf);

    const feld = gluecksradFeld(lauf.gluecksrad);
    const faktor = feld?.art === "faktor" ? feld.wert : 1;
    const bonus = feld?.art === "bonus" ? feld.wert : 0;
    const slotBonus = slotBoni.get(lauf.slot)?.[typ] ?? 0;
    const basis = hundertstel(lauf.km) * hundertstel(typ === "rad" ? einstellungen.euroProKmRad : einstellungen.euroProKmLaufband);
    const gesamt = basis * faktor + (bonus + slotBonus) * ZT;
    basisZt += basis;
    euroZt += gesamt;
    proLauf[lauf.id] = { basis: ztAufCent(basis), faktor, bonus, slotBonus, gesamt: ztAufCent(gesamt) };
  }
  for (const id of GERAETE_IDS) proGeraet[id] = runde2(proGeraet[id]);
  kmRad = runde2(kmRad);
  kmLaufband = runde2(kmLaufband);
  const euro = ztAufCent(euroZt);
  return {
    kmGesamt: runde2(kmRad + kmLaufband),
    kmRad,
    kmLaufband,
    euro,
    euroGluecksrad: runde2(euro - ztAufCent(basisZt)),
    proGeraet,
    proZelle,
    proLauf,
    anzahl: laeufe.length,
  };
}

/**
 * Was ein Eintrag an Spende bringt: Summe mit ihm minus Summe ohne ihn. Enthält die Euro,
 * die ein „… im Slot“-Feld den anderen Läufen derselben Stunde bringt.
 * andere = alle Läufe außer diesem (beim Bearbeiten ohne die alte Fassung).
 */
export function mehrSpende(andere: readonly Lauf[], kandidat: Lauf, einstellungen: Einstellungen): number {
  return runde2(berechne([...andere, kandidat], einstellungen).euro - berechne(andere, einstellungen).euro);
}

/** Läufe einer Stunde, für die ein „… im Slot“-Feld gilt (inklusive des Kandidaten) */
export function slotEmpfaenger(laeufe: readonly Lauf[], slot: number, feld: GluecksradFeld): number {
  return laeufe.filter((l) => l.slot === slot && slotFeldGilt(feld, geraet(l.geraet).typ)).length;
}

/** Gesamtwerte mit einer Nachkommastelle: „1.234,5“ */
export function formatKm(km: number): string {
  return km.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Einzelner Lauf wie eingegeben: „12,4“, „5,43“, „10“ */
export function formatKmGenau(km: number): string {
  return km.toLocaleString("de-DE", { maximumFractionDigits: 2 });
}

/** Wand: volle Euro, abgerundet („1.234 €“) – nie mehr versprechen, als zusammengekommen ist */
export function formatEuroVoll(euro: number): string {
  return `${Math.floor(euro + 1e-9).toLocaleString("de-DE")} €`;
}

/** Tablet: exakt mit Cent („1.234,50 €“) */
export function formatEuro(euro: number): string {
  return euro.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

/** Countdown „4 Tage 02:29:59“ bzw. „02:29:59“ */
export function formatDauer(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const tage = Math.floor(s / 86_400);
  const p = (n: number) => String(n).padStart(2, "0");
  const uhr = `${p(Math.floor((s % 86_400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
  return tage > 0 ? `${tage} ${tage === 1 ? "Tag" : "Tage"} ${uhr}` : uhr;
}

export type Phase = "vorher" | "laeuft" | "vorbei";

export function phase(jetztMs: number): Phase {
  if (jetztMs < START_MS) return "vorher";
  return jetztMs < ENDE_MS ? "laeuft" : "vorbei";
}
