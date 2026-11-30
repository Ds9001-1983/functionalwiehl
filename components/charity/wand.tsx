"use client";

import { Bike, Footprints, HeartHandshake, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CHARITY, GERAETE } from "@/content/charity";
import {
  aktuellerSlot,
  berechne,
  ENDE_MS,
  formatDauer,
  formatEuro,
  formatEuroVoll,
  formatKm,
  formatKmGenau,
  geraet,
  gluecksradFeld,
  mehrSpende,
  phase,
  SLOTS,
  slotUhrzeit,
  START_MS,
  STANDARD_EINSTELLUNGEN,
  zelle,
  type Aenderung,
  type Lauf,
} from "@/lib/charity/rechnen";
import { useJetzt, useStand } from "./use-stand";

/**
 * LED-Wand (OptiSigns, 16:9): feste Bühne 1920 × 1080, auf den Bildschirm skaliert.
 * Fragt alle 4 s den Stand ab, zeigt bei jedem neuen Lauf groß eine Einblendung.
 */

const BREITE = 1920;
const HOEHE = 1080;
const TAKT_MS = 4000;
const EINBLENDUNG_MS = 9000;
const STOERUNG_AB_MS = 30_000;

function abonniereGroesse(melden: () => void) {
  window.addEventListener("resize", melden);
  return () => window.removeEventListener("resize", melden);
}

function useSkalierung(): number {
  return useSyncExternalStore(
    abonniereGroesse,
    () => Math.min(window.innerWidth / BREITE, window.innerHeight / HOEHE),
    () => 0
  );
}

/** Zahl zählt in ~1,2 s auf den neuen Wert hoch (beim ersten Wert ohne Animation) */
function useHochzaehlen(ziel: number): number {
  const [wert, setWert] = useState(ziel);
  const von = useRef(ziel);
  useEffect(() => {
    const start = von.current;
    if (start === ziel) return;
    const t0 = performance.now();
    let frame = 0;
    const schritt = (t: number) => {
      const p = Math.min(1, (t - t0) / 1200);
      const weich = 1 - Math.pow(1 - p, 3);
      const aktuell = start + (ziel - start) * weich;
      setWert(aktuell);
      von.current = aktuell;
      if (p < 1) frame = requestAnimationFrame(schritt);
    };
    frame = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(frame);
  }, [ziel]);
  return wert;
}

/** Spalten des Stundenrasters: Tag, Uhrzeit, 4 Geräte */
const RASTER_SPALTEN = "grid-cols-[150px_repeat(4,minmax(0,1fr))]";
/** erste Stunde am Sonntag (00–01 Uhr) */
const TAG_WECHSEL = 24 - CHARITY.startStunde;

/**
 * Zelle im Stundenraster: Name links, „25,4 km“ rechtsbündig, Funkeln bei Glücksrad.
 * Mehrere Läufe (nur Altbestand der Probe) als „Beate · Bea“ mit Summe.
 */
function ZellenInhalt({ laeufe, laufend }: { laeufe: readonly Lauf[]; laufend: boolean }) {
  if (laeufe.length === 0) return null;
  const summe = Math.round(laeufe.reduce((s, l) => s + l.km, 0) * 100) / 100;
  return (
    <>
      <span className="truncate font-semibold">{laeufe.map((l) => l.name).join(" · ")}</span>
      {laeufe.some((l) => l.gluecksrad) && (
        <Sparkles className={`size-4 shrink-0 ${laufend ? "" : "text-cta"}`} aria-label="mit Glücksrad" />
      )}
      <span className={`ml-auto shrink-0 font-bold tabular-nums ${laufend ? "" : "text-cta"}`}>{formatKmGenau(summe)} km</span>
    </>
  );
}

export function Wand() {
  const [einblendung, setEinblendung] = useState<Lauf | null>(null);
  const ausblenden = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const beiAenderung = useCallback((a: Aenderung) => {
    if (a.art !== "neu" || !a.lauf) return;
    clearTimeout(ausblenden.current);
    setEinblendung(a.lauf);
    ausblenden.current = setTimeout(() => setEinblendung(null), EINBLENDUNG_MS);
  }, []);
  useEffect(() => () => clearTimeout(ausblenden.current), []);

  const { daten, fehlerSeit, versatz } = useStand(TAKT_MS, beiAenderung);
  const jetzt = useJetzt(versatz);
  const skalierung = useSkalierung();

  const einstellungen = daten?.einstellungen ?? STANDARD_EINSTELLUNGEN;
  const summen = berechne(daten?.laeufe ?? [], einstellungen);
  // Einblendung: Feld vom Glücksrad und was der Eintrag an Spende bringt (inkl. Bonus für die anderen im Slot)
  const einblendungFeld = einblendung ? gluecksradFeld(einblendung.gluecksrad) : null;
  const einblendungPlus =
    einblendung && einblendungFeld
      ? mehrSpende(
          (daten?.laeufe ?? []).filter((l) => l.id !== einblendung.id),
          einblendung,
          einstellungen
        )
      : null;
  const km = useHochzaehlen(summen.kmGesamt);
  const euro = useHochzaehlen(summen.euro);
  const maxGeraet = Math.max(1, ...Object.values(summen.proGeraet));
  const status = jetzt === null ? "vorher" : phase(jetzt);
  const laufenderSlot = jetzt === null ? -1 : aktuellerSlot(jetzt);
  const stoerung = fehlerSeit !== null && jetzt !== null && jetzt - versatz - fehlerSeit > STOERUNG_AB_MS;

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#121438]" data-testid="charity-wand">
      <div
        className="absolute left-1/2 top-1/2 flex flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top_left,#2e3192_0%,#1a1c4d_55%,#121438_100%)] text-cream"
        style={{
          width: BREITE,
          height: HOEHE,
          transform: `translate(-50%, -50%) scale(${skalierung || 1})`,
          visibility: skalierung ? "visible" : "hidden",
        }}
      >
        {/* Kopf */}
        <header className="flex h-[200px] shrink-0 items-center justify-between px-16 pt-4">
          <div>
            <p className="flex items-center gap-3 text-[24px] font-bold uppercase tracking-[0.2em] text-cta">
              <HeartHandshake className="size-8" aria-hidden />
              Functional Wiehl × {CHARITY.zugunsten}
            </p>
            <h1 className="mt-2 font-heading text-[64px] font-black leading-none text-cream">
              {CHARITY.titel}
            </h1>
            <p className="mt-2 text-[24px] text-cream/80">
              {CHARITY.untertitel} · {CHARITY.zeitraum}
            </p>
          </div>
          <div className="min-w-[440px] rounded-[28px] bg-white/10 px-10 py-5 text-right" data-testid="charity-countdown">
            <p className="text-[22px] font-bold uppercase tracking-[0.18em] text-cream/75">
              {status === "vorher" ? "Start in" : status === "laeuft" ? "Noch" : "Geschafft!"}
            </p>
            <p className="font-heading text-[64px] font-black leading-tight tabular-nums text-cream">
              {jetzt === null
                ? "–"
                : status === "vorher"
                  ? formatDauer(START_MS - jetzt)
                  : status === "laeuft"
                    ? formatDauer(ENDE_MS - jetzt)
                    : "Endstand"}
            </p>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 gap-8 px-16 pb-12">
          {/* Summen und Geräte */}
          <section className="flex w-[760px] shrink-0 flex-col gap-6">
            <div className="rounded-[32px] bg-white/10 px-10 py-7">
              <p className="text-[26px] font-bold uppercase tracking-[0.18em] text-cream/75">Kilometer gesamt</p>
              <p className="font-heading text-[136px] font-black leading-[1.05] tabular-nums" data-testid="charity-km">
                {formatKm(km)}
                <span className="ml-4 text-[60px] text-cream/70">km</span>
              </p>
            </div>
            <div className="rounded-[32px] bg-cta px-10 py-7 text-cta-foreground">
              <p className="whitespace-nowrap text-[23px] font-bold uppercase tracking-[0.12em]">Spenden für {CHARITY.zugunsten}</p>
              <p className="font-heading text-[120px] font-black leading-[1.05] tabular-nums" data-testid="charity-euro">
                {formatEuroVoll(euro)}
              </p>
            </div>
            <div className="grid flex-1 grid-cols-2 gap-5">
              {GERAETE.map((g) => {
                const Icon = g.typ === "rad" ? Bike : Footprints;
                const wert = summen.proGeraet[g.id];
                return (
                  <div key={g.id} className="flex flex-col justify-between rounded-[24px] bg-white/10 px-7 py-5">
                    <p className="flex items-center gap-3 text-[28px] font-bold">
                      <Icon className="size-9 text-cta" aria-hidden />
                      {g.name}
                    </p>
                    <p className="font-heading text-[54px] font-black leading-none tabular-nums">
                      {formatKm(wert)} <span className="text-[28px] text-cream/70">km</span>
                    </p>
                    <div className="h-3 overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-cta transition-[width] duration-1000"
                        style={{ width: `${(wert / maxGeraet) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Stundenraster wie die Papierliste */}
          <section className="flex min-w-0 flex-1 flex-col rounded-[28px] bg-white/[0.07] p-2" aria-label="Stundenplan">
            <div
              className={`grid ${RASTER_SPALTEN} rounded-[14px] bg-white/[0.16] text-[18px] font-bold uppercase tracking-[0.1em] text-cream/90`}
            >
              <span className="px-3 py-2.5">Uhrzeit</span>
              {GERAETE.map((g) => {
                const Icon = g.typ === "rad" ? Bike : Footprints;
                return (
                  <span key={g.id} className="flex min-w-0 items-center gap-2 border-l border-white/15 px-3 py-2.5">
                    <Icon className="size-5 shrink-0 text-cta" aria-hidden />
                    <span className="truncate">{g.name}</span>
                  </span>
                );
              })}
            </div>
            {/* Zeilen abwechselnd 10 % und 20 % hinterlegt (Dennis, 30.11.), laufende Stunde gelb */}
            <div className="mt-2 grid flex-1 grid-rows-[repeat(24,minmax(0,1fr))] gap-y-[3px]">
              {SLOTS.map((slot) => {
                const laufend = slot === laufenderSlot;
                const kuenftig = status === "laeuft" && slot > laufenderSlot;
                const tag = slot === 0 ? "Sa" : slot === TAG_WECHSEL ? "So" : "";
                return (
                  <div
                    key={slot}
                    data-testid={`zeile-${slot}`}
                    className={[
                      `grid ${RASTER_SPALTEN} items-stretch rounded-[8px] text-[19px] leading-none`,
                      laufend ? "bg-cta font-bold text-cta-foreground" : slot % 2 === 0 ? "bg-white/10" : "bg-white/20",
                      kuenftig ? "opacity-45" : "",
                      slot === TAG_WECHSEL ? "mt-2" : "",
                    ].join(" ")}
                  >
                    <span className="flex items-center gap-1.5 px-3 tabular-nums">
                      <span className={`w-7 text-[15px] font-black uppercase tracking-[0.08em] ${laufend ? "" : "text-cta"}`}>{tag}</span>
                      {slotUhrzeit(slot)}
                    </span>
                    {GERAETE.map((g) => (
                      <span
                        key={g.id}
                        className={`flex min-w-0 items-center gap-1.5 border-l px-3 text-[18px] ${laufend ? "border-cta-foreground/25" : "border-white/15"}`}
                        data-testid={`zelle-${g.id}-${slot}`}
                      >
                        <ZellenInhalt laeufe={summen.proZelle[zelle(g.id, slot)] ?? []} laufend={laufend} />
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
          </section>
        </main>

        {einblendung && (
          <div className="charity-einblendung absolute inset-0 flex items-center justify-center bg-[#121438]/80" data-testid="charity-einblendung">
            <div className="charity-karte rounded-[48px] bg-cta px-24 py-16 text-center text-cta-foreground shadow-2xl">
              <p className="text-[36px] font-bold uppercase tracking-[0.2em]">Neuer Lauf · Danke!</p>
              <p className="mt-4 font-heading text-[120px] font-black leading-none">{einblendung.name}</p>
              <p className="mt-6 font-heading text-[180px] font-black leading-none tabular-nums">
                +{formatKmGenau(einblendung.km)} km
              </p>
              <p className="mt-6 text-[40px] font-bold">
                {geraet(einblendung.geraet).name} · {slotUhrzeit(einblendung.slot)}
              </p>
              {einblendungFeld && (
                <p className="mt-6 rounded-[24px] bg-cta-foreground/10 px-8 py-3 text-[44px] font-black" data-testid="charity-einblendung-rad">
                  Glücksrad: {einblendungFeld.text}
                  {einblendungPlus !== null && einblendungPlus > 0 && ` · +${formatEuro(einblendungPlus)}`}
                </p>
              )}
            </div>
          </div>
        )}

        {stoerung && (
          <p className="absolute bottom-4 right-6 rounded-full bg-black/40 px-4 py-1 text-[18px] text-cream/80">
            Verbindung wird wiederhergestellt …
          </p>
        )}
      </div>
    </div>
  );
}
