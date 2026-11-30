"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Aenderung, StandAntwort } from "@/lib/charity/rechnen";

export type VollStand = Extract<StandAntwort, { laeufe: unknown }>;

const SPEICHER_KEY = "fw_charity_stand";

/**
 * Fragt GET /api/charity/stand/ im Takt ab. Ist der Stand gleich, kommt nur „unveraendert“ zurück.
 * - Server-Zeit → Versatz, damit eine falsch gehende Uhr (Player, Tablet) den Countdown nicht verfälscht
 * - Fehler: letzter Stand bleibt stehen, `fehlerSeit` sagt seit wann; ohne Stand zur Not der
 *   Schnappschuss aus localStorage (Wand nach Neuladen während einer Störung)
 * - `beiAenderung` meldet jede neue letzte Änderung, nicht die beim ersten Laden
 */
export function useStand(intervallMs: number, beiAenderung?: (a: Aenderung) => void) {
  const [daten, setDaten] = useState<VollStand | null>(null);
  const [fehlerSeit, setFehlerSeit] = useState<number | null>(null);
  const [versatz, setVersatz] = useState(0);
  const version = useRef<number | null>(null);
  const letzteZeit = useRef<string | null | undefined>(undefined);
  const melde = useRef(beiAenderung);
  useEffect(() => {
    melde.current = beiAenderung;
  });

  const laden = useCallback(async (komplett = false) => {
    const url = version.current === null || komplett ? "/api/charity/stand/" : `/api/charity/stand/?v=${version.current}`;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as StandAntwort;
      setVersatz(json.serverZeit - Date.now());
      setFehlerSeit(null);
      if (json.unveraendert) return;
      version.current = json.version;
      setDaten(json);
      const zeit = json.letzter?.zeit ?? null;
      if (letzteZeit.current !== undefined && zeit !== letzteZeit.current && json.letzter) melde.current?.(json.letzter);
      letzteZeit.current = zeit;
      try {
        localStorage.setItem(SPEICHER_KEY, JSON.stringify(json));
      } catch {
        /* voller oder gesperrter Speicher – egal */
      }
    } catch {
      setFehlerSeit((seit) => seit ?? Date.now());
      if (version.current === null) {
        try {
          const roh = localStorage.getItem(SPEICHER_KEY);
          if (roh) setDaten((d) => d ?? (JSON.parse(roh) as VollStand));
        } catch {
          /* kein Schnappschuss */
        }
      }
    }
  }, []);

  useEffect(() => {
    const erster = setTimeout(() => void laden(), 0);
    const takt = setInterval(() => void laden(), intervallMs);
    return () => {
      clearTimeout(erster);
      clearInterval(takt);
    };
  }, [laden, intervallMs]);

  return { daten, fehlerSeit, versatz, neuLaden: () => laden(true) };
}

function abonniereSekunde(melden: () => void) {
  const takt = setInterval(melden, 1000);
  return () => clearInterval(takt);
}

/** Aktuelle Zeit in ms, sekündlich neu; auf dem Server und vor dem Hydrieren null */
export function useJetzt(versatzMs = 0): number | null {
  const sekunde = useSyncExternalStore(
    abonniereSekunde,
    () => Math.floor(Date.now() / 1000),
    () => 0
  );
  return sekunde === 0 ? null : sekunde * 1000 + versatzMs;
}
