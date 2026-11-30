"use client";

import { Bike, Footprints, HeartHandshake } from "lucide-react";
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

/** „Tobi M. 25,4“ bzw. bei mehreren Läufen „Beate · Bea 48,6“ (Summe), damit die Zelle lesbar bleibt */
function zellenText(laeufe: readonly Lauf[]): string {
  if (laeufe.length === 0) return "";
  const summe = Math.round(laeufe.reduce((s, l) => s + l.km, 0) * 100) / 100;
  return `${laeufe.map((l) => l.name).join(" · ")} ${formatKmGenau(summe)}`;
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

        <main className="flex min-h-0 flex-1 gap-12 px-16 pb-12">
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
          <section className="flex min-w-0 flex-1 flex-col rounded-[28px] bg-white/[0.07] px-6 py-4" aria-label="Stundenplan">
            <div className="grid grid-cols-[100px_repeat(4,minmax(0,1fr))] gap-x-3 border-b border-white/20 pb-2 text-[20px] font-bold uppercase tracking-[0.1em] text-cream/75">
              <span>Uhrzeit</span>
              {GERAETE.map((g) => (
                <span key={g.id} className="truncate">
                  {g.name}
                </span>
              ))}
            </div>
            <div className="grid flex-1 grid-rows-[repeat(24,minmax(0,1fr))]">
              {SLOTS.map((slot) => {
                const laufend = slot === laufenderSlot;
                const kuenftig = status === "laeuft" && slot > laufenderSlot;
                return (
                  <div
                    key={slot}
                    className={[
                      "grid grid-cols-[100px_repeat(4,minmax(0,1fr))] items-center gap-x-3 rounded-[8px] px-2 text-[19px] leading-none",
                      laufend ? "bg-cta font-bold text-cta-foreground" : "",
                      kuenftig ? "opacity-45" : "",
                      slot === 24 - CHARITY.startStunde ? "border-t-2 border-cream/40" : "",
                    ].join(" ")}
                  >
                    <span className="tabular-nums">
                      {slot === 0 ? "Sa " : slot === 24 - CHARITY.startStunde ? "So " : ""}
                      {slotUhrzeit(slot).replace(" Uhr", "")}
                    </span>
                    {GERAETE.map((g) => {
                      const laeufe = summen.proZelle[zelle(g.id, slot)] ?? [];
                      return (
                        <span key={g.id} className="truncate" data-testid={`zelle-${g.id}-${slot}`}>
                          {zellenText(laeufe)}
                        </span>
                      );
                    })}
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
