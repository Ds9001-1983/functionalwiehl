"use client";

import { Bike, Footprints } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CHARITY, GERAETE, type GeraetId } from "@/content/charity";
import {
  berechne,
  erlaubteSlots,
  formatEuro,
  formatKm,
  formatKmGenau,
  geraet,
  parseKm,
  plausibel,
  pruefeName,
  slotLabel,
  STANDARD_EINSTELLUNGEN,
  vorauswahlSlot,
  type Lauf,
} from "@/lib/charity/rechnen";
import { FELD, KNOPF_HAUPT, KNOPF_ZWEIT, sende } from "./api";
import { useJetzt, useStand } from "./use-stand";

/**
 * Tablet im Studio: nach jedem Lauf Gerät, Stunde, Name und km eintragen.
 * Darunter alle Läufe (Bearbeiten, Löschen mit Rückgängig), €/km, Zurücksetzen, Abmelden.
 */

const FEHLER: Record<string, string> = {
  geraet: "Bitte ein Gerät wählen.",
  slot: "Diese Stunde ist noch nicht dran.",
  belegt: "Diese Stunde ist für das Gerät schon eingetragen. Bitte eine freie Stunde wählen oder den Lauf unten bearbeiten.",
  name: "Bitte einen Namen eintragen (höchstens 40 Zeichen).",
  km: "Bitte die Kilometer als Zahl eintragen, z. B. 12,4.",
  speicher: "Speichern ging gerade nicht. Bitte noch einmal tippen.",
  netz: "Keine Verbindung. Bitte WLAN prüfen und noch einmal tippen.",
  eingabe: "Die Eingabe war unvollständig.",
};

type Meldung = { art: "gut" | "fehler"; text: string; rueckgaengig?: Lauf };

export function Eingabe() {
  const { daten, neuLaden } = useStand(5000);
  const jetzt = useJetzt();

  const [geraetId, setGeraetId] = useState<GeraetId | null>(null);
  const [slotGewaehlt, setSlotGewaehlt] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [km, setKm] = useState("");
  const [bearbeitet, setBearbeitet] = useState<Lauf | null>(null);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [loeschWort, setLoeschWort] = useState("");

  const einstellungen = daten?.einstellungen ?? STANDARD_EINSTELLUNGEN;
  const summen = berechne(daten?.laeufe ?? [], einstellungen);
  const slots = jetzt === null ? [] : erlaubteSlots(jetzt);
  // Ein Lauf je Gerät und Stunde (Dennis, 30.11.): belegte Stunden des gewählten Geräts sperren.
  // Der Lauf, der gerade bearbeitet wird, belegt seine eigene Stunde nicht.
  const belegung = new Map<number, string>();
  if (geraetId) {
    for (const l of daten?.laeufe ?? []) if (l.geraet === geraetId && l.id !== bearbeitet?.id) belegung.set(l.slot, l.name);
  }
  const slotKandidat = slotGewaehlt ?? (jetzt === null ? 0 : vorauswahlSlot(jetzt));
  // Ist die Vorauswahl belegt, bleibt das Feld leer – nie still in eine andere Stunde springen
  const slot: number | null = belegung.has(slotKandidat) ? null : slotKandidat;
  const laeufe = [...(daten?.laeufe ?? [])].sort((a, b) => b.slot - a.slot || b.erstellt.localeCompare(a.erstellt));

  function fehlerText(status: number, json: Record<string, unknown>): string {
    if (status === 401) {
      window.location.reload();
      return "Bitte neu anmelden.";
    }
    return FEHLER[String(json.fehler)] ?? (status === 0 ? FEHLER.netz : FEHLER.speicher);
  }

  function formularLeeren() {
    setGeraetId(null);
    setSlotGewaehlt(null);
    setName("");
    setKm("");
    setBearbeitet(null);
  }

  async function speichern(e: React.FormEvent) {
    e.preventDefault();
    setMeldung(null);
    const kmWert = parseKm(km);
    const nameWert = pruefeName(name);
    if (!geraetId) return setMeldung({ art: "fehler", text: FEHLER.geraet });
    if (slot === null) return setMeldung({ art: "fehler", text: FEHLER.belegt });
    if (!nameWert) return setMeldung({ art: "fehler", text: FEHLER.name });
    if (kmWert === null) return setMeldung({ art: "fehler", text: FEHLER.km });
    if (!plausibel(geraetId, kmWert) && !window.confirm(`Wirklich ${formatKmGenau(kmWert)} km in einer Stunde auf ${geraet(geraetId).name}?`)) {
      return;
    }
    setLaedt(true);
    const body = { geraet: geraetId, slot, name: nameWert, km: kmWert };
    const { status, json } = bearbeitet
      ? await sende(`/api/charity/laeufe/${bearbeitet.id}/`, "PUT", body)
      : await sende("/api/charity/laeufe/", "POST", body);
    setLaedt(false);
    if (status !== 200) {
      if (status === 409) void neuLaden(); // Belegung auffrischen, die Stunde ist dann ausgegraut
      return setMeldung({ art: "fehler", text: fehlerText(status, json) });
    }
    setMeldung({
      art: "gut",
      text: `${bearbeitet ? "Geändert" : "Gespeichert"}: ${nameWert} · ${formatKmGenau(kmWert)} km · ${geraet(geraetId).name} · ${slotLabel(slot)}`,
    });
    formularLeeren();
    void neuLaden();
  }

  function bearbeiten(lauf: Lauf) {
    setBearbeitet(lauf);
    setGeraetId(lauf.geraet);
    setSlotGewaehlt(lauf.slot);
    setName(lauf.name);
    setKm(formatKmGenau(lauf.km));
    setMeldung(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function loeschen(lauf: Lauf) {
    if (!window.confirm(`Lauf von ${lauf.name} (${formatKmGenau(lauf.km)} km, ${geraet(lauf.geraet).name}) löschen?`)) return;
    const { status, json } = await sende(`/api/charity/laeufe/${lauf.id}/`, "DELETE");
    if (status !== 200) return setMeldung({ art: "fehler", text: fehlerText(status, json) });
    setMeldung({ art: "gut", text: `Gelöscht: ${lauf.name} · ${formatKmGenau(lauf.km)} km`, rueckgaengig: lauf });
    void neuLaden();
  }

  async function rueckgaengig(lauf: Lauf) {
    const { status, json } = await sende(`/api/charity/laeufe/${lauf.id}/`, "PUT", lauf);
    if (status === 409) {
      void neuLaden();
      return setMeldung({ art: "fehler", text: `Nicht wiederhergestellt: ${geraet(lauf.geraet).name} hat in dieser Stunde inzwischen einen anderen Lauf.` });
    }
    if (status !== 200) return setMeldung({ art: "fehler", text: fehlerText(status, json) });
    setMeldung({ art: "gut", text: `Wiederhergestellt: ${lauf.name} · ${formatKmGenau(lauf.km)} km` });
    void neuLaden();
  }

  async function einstellungenSpeichern(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const { status, json } = await sende("/api/charity/einstellungen/", "PUT", {
      euroProKmRad: String(form.get("rad") ?? ""),
      euroProKmLaufband: String(form.get("laufband") ?? ""),
    });
    setMeldung(
      status === 200
        ? { art: "gut", text: "€ pro km gespeichert." }
        : { art: "fehler", text: status === 400 ? "Bitte Beträge zwischen 0 und 100 eintragen, z. B. 0,50." : fehlerText(status, json) }
    );
    void neuLaden();
  }

  async function allesLoeschen() {
    const { status, json } = await sende("/api/charity/zuruecksetzen/", "POST", { bestaetigung: loeschWort });
    if (status !== 200) return setMeldung({ art: "fehler", text: status === 400 ? "Bitte LÖSCHEN eintippen." : fehlerText(status, json) });
    setLoeschWort("");
    setMeldung({ art: "gut", text: "Alle Läufe gelöscht." });
    void neuLaden();
  }

  async function abmelden(ueberall: boolean) {
    await sende("/api/charity/abmelden/", "POST", { ueberall });
    window.location.reload();
  }

  return (
    <main className="min-h-svh bg-sand px-4 py-6 text-brand sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-brand/70">{CHARITY.untertitel}</p>
            <h1 className="mt-1 text-4xl">Kilometer eintragen</h1>
          </div>
          <div className="text-right text-lg">
            <p>
              <strong>{formatKm(summen.kmGesamt)} km</strong> · <strong>{formatEuro(summen.euro)}</strong>
            </p>
            <p className="text-brand/70">{summen.anzahl} Läufe</p>
          </div>
        </header>

        <form onSubmit={speichern} className="space-y-5 rounded-[28px] bg-white p-6 shadow-sm" aria-label="Lauf eintragen">
          {bearbeitet && (
            <p className="rounded-2xl bg-cta px-4 py-3 text-lg font-bold text-cta-foreground">
              Lauf von {bearbeitet.name} wird bearbeitet.
            </p>
          )}
          <fieldset>
            <legend className="mb-3 text-lg font-bold">Gerät</legend>
            <div className="grid grid-cols-2 gap-3">
              {GERAETE.map((g) => {
                const Icon = g.typ === "rad" ? Bike : Footprints;
                const aktiv = geraetId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={aktiv}
                    onClick={() => setGeraetId(g.id)}
                    className={`flex min-h-20 items-center justify-center gap-3 rounded-2xl border-2 text-xl font-bold transition ${
                      aktiv ? "border-brand bg-brand text-cream" : "border-brand/25 bg-white text-brand hover:border-brand"
                    }`}
                  >
                    <Icon className="size-7" aria-hidden />
                    {g.name}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="charity-slot" className="mb-2 block text-lg font-bold">
                Stunde
              </label>
              <select
                id="charity-slot"
                className={FELD}
                value={slot ?? ""}
                onChange={(e) => setSlotGewaehlt(Number(e.target.value))}
              >
                {slot === null && (
                  <option value="" disabled>
                    Bitte eine freie Stunde wählen
                  </option>
                )}
                {slots.map((s) => (
                  <option key={s} value={s} disabled={belegung.has(s)}>
                    {slotLabel(s)}
                    {belegung.has(s) ? ` – belegt (${belegung.get(s)})` : ""}
                  </option>
                ))}
              </select>
              {geraetId && belegung.size > 0 && (
                <p className="mt-2 text-base text-brand/70">
                  Belegte Stunden von {geraet(geraetId).name} sind gesperrt. Korrekturen unten über „Bearbeiten“.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="charity-name" className="mb-2 block text-lg font-bold">
                Name
              </label>
              <input
                id="charity-name"
                className={FELD}
                value={name}
                maxLength={40}
                autoComplete="off"
                placeholder="z. B. Tobi M."
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="charity-km" className="mb-2 block text-lg font-bold">
                Kilometer
              </label>
              <input
                id="charity-km"
                className={FELD}
                value={km}
                inputMode="decimal"
                autoComplete="off"
                placeholder="z. B. 12,4"
                onChange={(e) => setKm(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button type="submit" className={`${KNOPF_HAUPT} flex-1`} disabled={laedt}>
              {laedt ? "Speichert …" : bearbeitet ? "Änderung speichern" : "Speichern"}
            </button>
            {bearbeitet && (
              <button type="button" className={KNOPF_ZWEIT} onClick={formularLeeren}>
                Abbrechen
              </button>
            )}
          </div>
        </form>

        {meldung && (
          <div
            role={meldung.art === "fehler" ? "alert" : "status"}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 text-lg ${
              meldung.art === "fehler" ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"
            }`}
          >
            <span>{meldung.text}</span>
            {meldung.rueckgaengig && (
              <button type="button" className={KNOPF_ZWEIT} onClick={() => rueckgaengig(meldung.rueckgaengig!)}>
                Rückgängig
              </button>
            )}
          </div>
        )}

        <section className="rounded-[28px] bg-white p-6 shadow-sm" aria-labelledby="charity-laeufe">
          <h2 id="charity-laeufe" className="text-2xl">
            Alle Läufe
          </h2>
          {laeufe.length === 0 ? (
            <p className="mt-3 text-lg text-brand/70">Noch keine Läufe eingetragen.</p>
          ) : (
            <ul className="mt-3 divide-y divide-brand/10">
              {laeufe.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="text-lg">
                    <p className="font-bold">
                      {l.name} · {formatKmGenau(l.km)} km
                    </p>
                    <p className="text-brand/70">
                      {geraet(l.geraet).name} · {slotLabel(l.slot)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className={KNOPF_ZWEIT} onClick={() => bearbeiten(l)}>
                      Bearbeiten
                    </button>
                    <button type="button" className={`${KNOPF_ZWEIT} border-red-700 text-red-700`} onClick={() => loeschen(l)}>
                      Löschen
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[28px] bg-white p-6 shadow-sm" aria-labelledby="charity-einstellungen">
          <h2 id="charity-einstellungen" className="text-2xl">
            Spende pro Kilometer
          </h2>
          <form
            key={`${einstellungen.euroProKmRad}-${einstellungen.euroProKmLaufband}`}
            onSubmit={einstellungenSpeichern}
            className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <div>
              <label htmlFor="charity-euro-rad" className="mb-2 block text-lg font-bold">
                € pro km Fahrrad
              </label>
              <input
                id="charity-euro-rad"
                name="rad"
                className={FELD}
                inputMode="decimal"
                defaultValue={String(einstellungen.euroProKmRad).replace(".", ",")}
              />
            </div>
            <div>
              <label htmlFor="charity-euro-laufband" className="mb-2 block text-lg font-bold">
                € pro km Laufband
              </label>
              <input
                id="charity-euro-laufband"
                name="laufband"
                className={FELD}
                inputMode="decimal"
                defaultValue={String(einstellungen.euroProKmLaufband).replace(".", ",")}
              />
            </div>
            <button type="submit" className={KNOPF_HAUPT}>
              Speichern
            </button>
          </form>
        </section>

        <section className="space-y-4 rounded-[28px] bg-white p-6 shadow-sm" aria-labelledby="charity-verwaltung">
          <h2 id="charity-verwaltung" className="text-2xl">
            Verwaltung
          </h2>
          <div className="flex flex-wrap gap-3">
            <Link href="/charity/" target="_blank" className={KNOPF_ZWEIT}>
              Wand-Ansicht öffnen
            </Link>
            <button type="button" className={KNOPF_ZWEIT} onClick={() => abmelden(false)}>
              Abmelden
            </button>
            <button type="button" className={KNOPF_ZWEIT} onClick={() => abmelden(true)}>
              Alle Geräte abmelden
            </button>
          </div>
          <div className="rounded-2xl border-2 border-red-200 p-4">
            <label htmlFor="charity-loeschen" className="block text-lg font-bold text-red-800">
              Alle Läufe löschen (z. B. nach der Probe): LÖSCHEN eintippen
            </label>
            <div className="mt-3 flex flex-wrap gap-3">
              <input
                id="charity-loeschen"
                className={`${FELD} max-w-xs`}
                value={loeschWort}
                autoComplete="off"
                onChange={(e) => setLoeschWort(e.target.value)}
              />
              <button
                type="button"
                className={`${KNOPF_ZWEIT} border-red-700 text-red-700`}
                disabled={loeschWort.trim().toUpperCase() !== "LÖSCHEN"}
                onClick={allesLoeschen}
              >
                Alle Läufe löschen
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
