import { expect, test } from "@playwright/test";
import { charityAnmeldung, MAX_CODE_VERSUCHE } from "../lib/charity/anmeldung";
import {
  berechne,
  ENDE_MS,
  erlaubteSlots,
  formatDauer,
  formatEuroVoll,
  mehrSpende,
  parseEuro,
  parseKm,
  pruefeLauf,
  pruefeName,
  slotLabel,
  slotUhrzeit,
  START_MS,
  vorauswahlSlot,
  type Lauf,
} from "../lib/charity/rechnen";
import { charityStore, memoryPipeline } from "../lib/charity/speicher";

/** Reine Logik der Charity-Challenge: Slots, Eingaben, Summen, Speicher und Anmeldung. */

const STUNDE = 3_600_000;
const neueDb = () => memoryPipeline({ daten: new Map(), ablauf: new Map() });

function lauf(teil: Partial<Lauf>): Lauf {
  return { id: crypto.randomUUID(), geraet: "rad1", slot: 0, name: "Test", km: 10, erstellt: new Date().toISOString(), ...teil };
}

test.describe("Charity: Rechnen", () => {
  test("Slots beschriften wie die Papierliste", () => {
    expect(START_MS).toBe(Date.parse("2026-12-05T11:00:00Z"));
    expect(ENDE_MS - START_MS).toBe(24 * STUNDE);
    expect(slotUhrzeit(0)).toBe("12–13 Uhr");
    expect(slotUhrzeit(11)).toBe("23–24 Uhr");
    // zweistellig (Dennis, 30.11.): „00–01 Uhr“ statt „0–1 Uhr“
    expect(slotUhrzeit(12)).toBe("00–01 Uhr");
    expect(slotUhrzeit(21)).toBe("09–10 Uhr");
    expect(slotUhrzeit(22)).toBe("10–11 Uhr");
    expect(slotUhrzeit(23)).toBe("11–12 Uhr");
    expect(slotLabel(0)).toBe("Sa 05.12. · 12–13 Uhr");
    expect(slotLabel(12)).toBe("So 06.12. · 00–01 Uhr");
  });

  test("Vorauswahl: bis 20 Minuten nach der vollen Stunde der beendete Slot", () => {
    expect(vorauswahlSlot(START_MS - STUNDE)).toBe(0);
    expect(vorauswahlSlot(START_MS + 10 * 60_000)).toBe(0);
    expect(vorauswahlSlot(START_MS + STUNDE + 5 * 60_000)).toBe(0);
    expect(vorauswahlSlot(START_MS + STUNDE + 25 * 60_000)).toBe(1);
    expect(vorauswahlSlot(ENDE_MS + 5 * 60_000)).toBe(23);
  });

  test("Wählbare Slots: vorher alle, während des Events keine künftigen", () => {
    expect(erlaubteSlots(START_MS - 1)).toHaveLength(24);
    expect(erlaubteSlots(START_MS + 2 * STUNDE + 1)).toEqual([0, 1, 2]);
    expect(erlaubteSlots(ENDE_MS + 1)).toHaveLength(24);
  });

  test("km, Namen und €/km werden streng geprüft", () => {
    expect(parseKm("12,4")).toBe(12.4);
    expect(parseKm(" 5.43 ")).toBe(5.43);
    expect(parseKm(10)).toBe(10);
    for (const falsch of ["", "0", "abc", "12,345", "100", "-3", "1e2", null]) expect(parseKm(falsch)).toBeNull();
    expect(pruefeName("  Tobi   M. ")).toBe("Tobi M.");
    expect(pruefeName("")).toBeNull();
    expect(pruefeName("x".repeat(41))).toBeNull();
    expect(parseEuro("0,50")).toBe(0.5);
    expect(parseEuro("101")).toBeNull();
    expect(pruefeLauf({ geraet: "lauf2", slot: 3, name: "Bea", km: "7,5" }, START_MS - 1)).toEqual({
      ok: true,
      lauf: { geraet: "lauf2", slot: 3, name: "Bea", km: 7.5 },
    });
    expect(pruefeLauf({ geraet: "lauf9", slot: 3, name: "Bea", km: "7,5" }, START_MS - 1)).toEqual({ ok: false, fehler: "geraet" });
    expect(pruefeLauf({ geraet: "rad1", slot: 5, name: "Bea", km: "7" }, START_MS + 1)).toEqual({ ok: false, fehler: "slot" });
  });

  test("Summen und Spende: km × €/km getrennt nach Rad und Laufband", () => {
    const summen = berechne(
      [lauf({ geraet: "rad1", km: 20.5 }), lauf({ geraet: "rad2", km: 9.5 }), lauf({ geraet: "lauf1", km: 8.25, slot: 4 })],
      { euroProKmRad: 0.5, euroProKmLaufband: 1 }
    );
    expect(summen.kmGesamt).toBe(38.25);
    expect(summen.kmRad).toBe(30);
    expect(summen.kmLaufband).toBe(8.25);
    expect(summen.euro).toBe(23.25);
    expect(summen.proGeraet).toEqual({ rad1: 20.5, rad2: 9.5, lauf1: 8.25, lauf2: 0 });
    expect(summen.proZelle["lauf1:4"]).toHaveLength(1);
    expect(formatEuroVoll(23.99)).toBe("23 €");
    expect(formatDauer(26 * STUNDE + 61_000)).toBe("1 Tag 02:01:01");
  });

  test("Spende exakt auf Cent, halbe Cent runden auf", () => {
    // 12,01 km × 0,50 € = 6,005 € → 6,01 € (mit Gleitkomma wäre es 6,00 €)
    expect(berechne([lauf({ km: 12.01 })], { euroProKmRad: 0.5, euroProKmLaufband: 1 }).euro).toBe(6.01);
  });
});

test.describe("Charity: Glücksrad", () => {
  const EIN_EURO = { euroProKmRad: 1, euroProKmLaufband: 1 };
  const spende = (l: Lauf, laeufe: Lauf[] = [l], e = EIN_EURO) => berechne(laeufe, e).proLauf[l.id].gesamt;

  test("Eigene Felder wie auf der Skizze (10 km bei 1 €/km)", () => {
    const erwartet: Record<string, number> = {
      "km-x2": 20,
      "km-x3": 30,
      "trost-1": 11,
      "einsatz-2": 12,
      "einsatz-3": 13,
      "einsatz-4": 14,
      "einsatz-5": 15,
    };
    for (const [feld, euro] of Object.entries(erwartet)) {
      expect(spende(lauf({ km: 10, gluecksrad: feld as Lauf["gluecksrad"] })), feld).toBe(euro);
    }
    // nicht gedreht bzw. Altbestand ohne Feld
    expect(spende(lauf({ km: 10 }))).toBe(10);
  });

  test("Felder für den Slot gelten für die Gruppe derselben Stunde, auch für den, der gedreht hat", () => {
    const stunde = (felder: Partial<Record<"rad1" | "rad2" | "lauf1" | "lauf2", Lauf["gluecksrad"]>>) =>
      (["rad1", "rad2", "lauf1", "lauf2"] as const).map((g) => lauf({ geraet: g, slot: 5, km: 10, gluecksrad: felder[g] }));

    let laeufe = stunde({ lauf1: "laeufer-3" });
    let summen = berechne(laeufe, EIN_EURO);
    expect(laeufe.map((l) => summen.proLauf[l.id].gesamt)).toEqual([10, 10, 13, 13]);
    expect(summen.euro).toBe(46);
    expect(summen.euroGluecksrad).toBe(6);

    laeufe = stunde({ rad2: "radfahrer-2" });
    summen = berechne(laeufe, EIN_EURO);
    expect(laeufe.map((l) => summen.proLauf[l.id].gesamt)).toEqual([12, 12, 10, 10]);

    laeufe = stunde({ rad1: "team-2" });
    summen = berechne(laeufe, EIN_EURO);
    expect(laeufe.map((l) => summen.proLauf[l.id].gesamt)).toEqual([12, 12, 12, 12]);
    expect(summen.euro).toBe(48);

    // andere Stunden bekommen nichts
    const nebenan = lauf({ geraet: "lauf1", slot: 6, km: 10 });
    expect(berechne([...laeufe, nebenan], EIN_EURO).proLauf[nebenan.id].gesamt).toBe(10);
  });

  test("Bonus für den Slot gilt auch für später Eingetragene, wandert beim Verschieben und fällt beim Löschen weg", () => {
    const radler = lauf({ geraet: "rad1", slot: 2, km: 10, gluecksrad: "laeufer-3" });
    // Radfahrer dreht „Alle Läufer“: er selbst bekommt nichts, Läufer gibt es noch keine
    expect(berechne([radler], EIN_EURO).euro).toBe(10);
    const laeuferin = lauf({ geraet: "lauf2", slot: 2, km: 10 });
    expect(spende(laeuferin, [radler, laeuferin])).toBe(13);
    // Verschieben in eine andere Stunde: Bonus wandert mit
    expect(spende(laeuferin, [{ ...radler, slot: 3 }, laeuferin])).toBe(10);
    // Löschen: Bonus fällt weg
    expect(spende(laeuferin, [laeuferin])).toBe(10);
    // zwei „Alle Läufer“ in einer Stunde zählen beide
    const zweite = lauf({ geraet: "lauf1", slot: 2, km: 10, gluecksrad: "laeufer-3" });
    expect(spende(laeuferin, [radler, zweite, laeuferin])).toBe(16);
  });

  test("Faktor gilt nur für die eigenen km × €/km, km bleiben echt", () => {
    const e = { euroProKmRad: 0.5, euroProKmLaufband: 1 };
    const a = lauf({ geraet: "rad1", slot: 1, km: 10, gluecksrad: "km-x2" });
    const b = lauf({ geraet: "rad2", slot: 1, km: 10, gluecksrad: "team-2" });
    const summen = berechne([a, b], e);
    expect(summen.proLauf[a.id]).toEqual({ basis: 5, faktor: 2, bonus: 0, slotBonus: 2, gesamt: 12 });
    expect(summen.proLauf[b.id].gesamt).toBe(7);
    expect(summen.euro).toBe(19);
    expect(summen.euroGluecksrad).toBe(9);
    expect(summen.kmGesamt).toBe(20);
  });

  test("mehrSpende rechnet den Bonus für die anderen mit, beim Bearbeiten ohne die alte Fassung", () => {
    const andere = (["rad1", "rad2", "lauf1"] as const).map((g) => lauf({ geraet: g, slot: 7, km: 10 }));
    const neu = lauf({ geraet: "lauf2", slot: 7, km: 10, gluecksrad: "team-2" });
    // 10 € eigene km + 4 × 2 € Teambonus
    expect(mehrSpende(andere, neu, EIN_EURO)).toBe(18);
    // Bearbeiten von „Teambonus“ auf „nicht gedreht“: die Spende sinkt um 8 €
    const ohne = { ...neu, gluecksrad: undefined };
    expect(berechne([...andere, ohne], EIN_EURO).euro - berechne([...andere, neu], EIN_EURO).euro).toBe(-8);
  });

  test("pruefeLauf übernimmt das Feld, leer heißt nicht gedreht, Unbekanntes wird abgelehnt", () => {
    const basis = { geraet: "rad1", slot: 3, name: "Bea", km: "7,5" };
    expect(pruefeLauf({ ...basis, gluecksrad: "km-x2" }, START_MS - 1)).toEqual({
      ok: true,
      lauf: { geraet: "rad1", slot: 3, name: "Bea", km: 7.5, gluecksrad: "km-x2" },
    });
    for (const leer of [undefined, null, ""]) {
      const ergebnis = pruefeLauf({ ...basis, gluecksrad: leer }, START_MS - 1);
      expect(ergebnis.ok && "gluecksrad" in ergebnis.lauf).toBe(false);
    }
    for (const falsch of ["km-x9", 2, true, {}]) {
      expect(pruefeLauf({ ...basis, gluecksrad: falsch }, START_MS - 1)).toEqual({ ok: false, fehler: "gluecksrad" });
    }
  });

  test("Speicher behält das Feld; Bearbeiten auf „nicht gedreht“ entfernt es", async () => {
    const store = charityStore(neueDb(), "charity:test");
    const a = lauf({ gluecksrad: "einsatz-5" });
    await store.speichereLauf(a, "neu");
    expect((await store.lauf(a.id))?.gluecksrad).toBe("einsatz-5");
    await store.speichereLauf({ ...a, gluecksrad: undefined }, "geaendert");
    expect((await store.lauf(a.id))?.gluecksrad).toBeUndefined();
  });
});

test.describe("Charity: Speicher", () => {
  test("Läufe speichern, ändern, löschen; Version steigt bei jedem Schreiben", async () => {
    const store = charityStore(neueDb(), "charity:test");
    expect(await store.version()).toBe(0);
    const a = lauf({ name: "Anna" });
    await store.speichereLauf(a, "neu");
    await store.speichereLauf(lauf({ name: "Ben", geraet: "lauf1" }), "neu");
    let stand = await store.stand();
    expect(stand.version).toBe(2);
    expect(stand.laeufe.map((l) => l.name).sort()).toEqual(["Anna", "Ben"]);
    expect(stand.letzter?.art).toBe("neu");
    expect(stand.letzter?.lauf?.name).toBe("Ben");

    await store.speichereLauf({ ...a, km: 11 }, "geaendert");
    expect((await store.lauf(a.id))?.km).toBe(11);
    expect(await store.loescheLauf(a.id)).toMatchObject({ name: "Anna" });
    expect(await store.loescheLauf(a.id)).toBeNull();

    await store.setzeEinstellungen({ euroProKmRad: 0.5, euroProKmLaufband: 1 });
    await store.zuruecksetzen();
    stand = await store.stand();
    expect(stand.laeufe).toEqual([]);
    expect(stand.einstellungen).toEqual({ euroProKmRad: 0.5, euroProKmLaufband: 1 });
    expect(stand.letzter?.art).toBe("zurueckgesetzt");
    expect(stand.version).toBe(6);
  });
});

test.describe("Charity: ein Lauf je Gerät und Stunde", () => {
  test("zweiter Eintrag, Verschieben, Löschen, Rückgängig und Zurücksetzen", async () => {
    const store = charityStore(neueDb(), "charity:test");
    const a = lauf({ geraet: "rad1", slot: 3, name: "Anna" });
    expect(await store.speichereLauf(a, "neu")).toBe("ok");
    expect(await store.speichereLauf(lauf({ geraet: "rad1", slot: 3, name: "Ben" }), "neu")).toBe("belegt");
    expect(await store.speichereLauf(lauf({ geraet: "rad2", slot: 3, name: "Ben" }), "neu")).toBe("ok");
    expect((await store.stand()).laeufe).toHaveLength(2);

    // Verschieben gibt die alte Stunde frei
    expect(await store.speichereLauf({ ...a, slot: 4 }, "geaendert")).toBe("ok");
    expect(await store.speichereLauf(lauf({ geraet: "rad1", slot: 3, name: "Cem" }), "neu")).toBe("ok");
    // Ändern auf eine belegte Stunde scheitert, der Lauf bleibt, wo er war
    expect(await store.speichereLauf({ ...a, slot: 3 }, "geaendert")).toBe("belegt");
    expect((await store.lauf(a.id))?.slot).toBe(4);
    // Gleiche Stunde behalten und nur km ändern geht
    expect(await store.speichereLauf({ ...a, slot: 4, km: 22 }, "geaendert")).toBe("ok");

    // Löschen gibt frei; Rückgängig nur, solange die Stunde frei ist
    await store.loescheLauf(a.id);
    expect(await store.speichereLauf(lauf({ geraet: "rad1", slot: 4, name: "Dora" }), "neu")).toBe("ok");
    expect(await store.speichereLauf({ ...a, slot: 4 }, "geaendert")).toBe("belegt");

    await store.zuruecksetzen();
    expect(await store.speichereLauf(lauf({ geraet: "rad1", slot: 3 }), "neu")).toBe("ok");
  });

  test("Altbestand ohne Reservierung (Probe vom 30.11.) sperrt die Stunde trotzdem", async () => {
    const pipeline = neueDb();
    const alt = lauf({ geraet: "lauf1", slot: 2, name: "Alt" });
    await pipeline([["HSET", "charity:test:laeufe", alt.id, JSON.stringify(alt)]]);
    const store = charityStore(pipeline, "charity:test");
    expect(await store.speichereLauf(lauf({ geraet: "lauf1", slot: 2 }), "neu")).toBe("belegt");
    // die gescheiterte Reservierung bleibt nicht hängen
    expect(await pipeline([["HGET", "charity:test:belegt", "lauf1:2"]])).toEqual([null]);
    // den Altbestand selbst bearbeiten geht
    expect(await store.speichereLauf({ ...alt, km: 12 }, "geaendert")).toBe("ok");
  });
});

test.describe("Charity: Anmeldung", () => {
  test("Link gilt genau einmal und ergibt eine Sitzung", async () => {
    const anmeldung = charityAnmeldung(neueDb(), "charity:test");
    const { token } = await anmeldung.neueAnfrage();
    const sitzung = await anmeldung.loeseLinkEin(token);
    expect(sitzung).toBeTruthy();
    expect(await anmeldung.pruefeSitzung(sitzung!)).toBe(true);
    expect(await anmeldung.loeseLinkEin(token)).toBeNull();
    await anmeldung.beendeSitzung(sitzung!);
    expect(await anmeldung.pruefeSitzung(sitzung!)).toBe(false);
  });

  test("Code nur zur eigenen Anfrage, höchstens 5 Versuche, danach auch der Link weg", async () => {
    const anmeldung = charityAnmeldung(neueDb(), "charity:test");
    const a = await anmeldung.neueAnfrage();
    const b = await anmeldung.neueAnfrage();
    expect(await anmeldung.loeseCodeEin(b.anfrageId, a.code === b.code ? "000000" : a.code)).toBeNull();
    const falsch = a.code === "123456" ? "654321" : "123456";
    for (let i = 0; i < MAX_CODE_VERSUCHE; i++) expect(await anmeldung.loeseCodeEin(a.anfrageId, falsch)).toBeNull();
    expect(await anmeldung.loeseCodeEin(a.anfrageId, a.code)).toBeNull();
    expect(await anmeldung.loeseLinkEin(a.token)).toBeNull();

    const s = await anmeldung.loeseCodeEin(b.anfrageId, b.code);
    expect(await anmeldung.pruefeSitzung(s!)).toBe(true);
  });

  test("Alle Geräte abmelden", async () => {
    const anmeldung = charityAnmeldung(neueDb(), "charity:test");
    const s1 = await anmeldung.loeseLinkEin((await anmeldung.neueAnfrage()).token);
    const s2 = await anmeldung.loeseLinkEin((await anmeldung.neueAnfrage()).token);
    await anmeldung.beendeAlle();
    expect(await anmeldung.pruefeSitzung(s1!)).toBe(false);
    expect(await anmeldung.pruefeSitzung(s2!)).toBe(false);
  });
});
