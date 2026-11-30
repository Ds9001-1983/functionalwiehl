"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CHARITY } from "@/content/charity";
import { FELD, KNOPF_HAUPT, KNOPF_ZWEIT, sende } from "./api";

function Rahmen({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-svh bg-sand px-5 py-10">
      <div className="mx-auto max-w-xl rounded-[28px] bg-white p-8 shadow-sm">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-brand/70">{CHARITY.untertitel}</p>
        {children}
      </div>
    </main>
  );
}

const FEHLER: Record<string, string> = {
  zu_viele: "Zu viele Anfragen. Bitte in ein paar Minuten noch einmal versuchen.",
  mail: "Die Mail konnte nicht verschickt werden. Bitte gleich noch einmal versuchen.",
  speicher: "Der Speicher ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.",
  ungueltig: "Der Code stimmt nicht oder ist abgelaufen.",
  netz: "Keine Verbindung. Bitte WLAN prüfen.",
};

/** Anmeldung am Tablet: Link an gym@ anfordern, dann Code eingeben oder den Link antippen. */
export function Login() {
  const [ref, setRef] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);

  async function anfordern() {
    setLaedt(true);
    setFehler(null);
    const { status, json } = await sende("/api/charity/anmelden/", "POST");
    setLaedt(false);
    if (status === 200 && typeof json.ref === "string") setRef(json.ref);
    else setFehler(FEHLER[String(json.fehler)] ?? FEHLER.netz);
  }

  async function einloesen(e: React.FormEvent) {
    e.preventDefault();
    setLaedt(true);
    setFehler(null);
    const { status, json } = await sende("/api/charity/anmelden/einloesen/", "POST", { code });
    if (status === 200) {
      window.location.reload();
      return;
    }
    setLaedt(false);
    setFehler(FEHLER[String(json.fehler)] ?? FEHLER.netz);
  }

  return (
    <Rahmen>
      <h1 className="mt-2 text-4xl">Kilometer eintragen</h1>
      <p className="mt-4 text-lg text-brand/80">
        Zum Eintragen einmal anmelden. Der Link und ein Code gehen an das Postfach von Functional (gym@).
      </p>
      {ref === null ? (
        <button type="button" className={`${KNOPF_HAUPT} mt-8 w-full`} onClick={anfordern} disabled={laedt}>
          {laedt ? "Wird gesendet …" : "Anmeldelink an gym@ senden"}
        </button>
      ) : (
        <form onSubmit={einloesen} className="mt-8 space-y-4">
          <p className="rounded-2xl bg-sand px-4 py-3 text-lg text-brand" role="status">
            Mail ist unterwegs (Ref. {ref}). Den Knopf in der Mail auf diesem Tablet antippen oder den Code hier eingeben.
          </p>
          <label className="block text-lg font-bold text-brand" htmlFor="charity-code">
            Code aus der Mail
          </label>
          <input
            id="charity-code"
            className={`${FELD} text-center text-3xl tracking-[0.3em]`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
          <button type="submit" className={`${KNOPF_HAUPT} w-full`} disabled={laedt || code.length !== 6}>
            Anmelden
          </button>
          <button type="button" className={`${KNOPF_ZWEIT} w-full`} onClick={anfordern} disabled={laedt}>
            Neue Mail senden
          </button>
        </form>
      )}
      {fehler && (
        <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-lg text-red-800" role="alert">
          {fehler}
        </p>
      )}
    </Rahmen>
  );
}

/** Seite hinter dem Link aus der Mail: erst der Knopf löst den Link ein. */
export function LinkEinloesen({ token }: { token: string }) {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);

  async function anmelden() {
    setLaedt(true);
    const { status } = await sende("/api/charity/anmelden/einloesen/", "POST", { token });
    if (status === 200) {
      router.replace("/charity/eintragen/");
      return;
    }
    setLaedt(false);
    setFehler("Der Link ist abgelaufen oder wurde schon benutzt. Bitte eine neue Mail anfordern.");
  }

  return (
    <Rahmen>
      <h1 className="mt-2 text-4xl">Anmelden</h1>
      <p className="mt-4 text-lg text-brand/80">Dieses Gerät für die Kilometer-Eingabe anmelden (14 Tage gültig).</p>
      <button type="button" className={`${KNOPF_HAUPT} mt-8 w-full`} onClick={anmelden} disabled={laedt || !token}>
        {laedt ? "Wird angemeldet …" : "Jetzt anmelden"}
      </button>
      {fehler && (
        <div className="mt-4 space-y-4">
          <p className="rounded-2xl bg-red-50 px-4 py-3 text-lg text-red-800" role="alert">
            {fehler}
          </p>
          <Link href="/charity/eintragen/" className={`${KNOPF_ZWEIT} w-full`}>
            Zur Anmeldung
          </Link>
        </div>
      )}
    </Rahmen>
  );
}
