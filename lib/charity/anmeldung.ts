import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { RedisPipeline } from "../upstash-rest";

/**
 * Anmeldung am Charity-Tablet (Entscheidung 30.11.2026, nach dem Muster Seeliebe):
 * - Anfrage → Mail an gym@ mit Link (15 min, einmalig, Einlösen erst per Knopf, damit
 *   Mail-Scanner ihn nicht verbrauchen) und 6-stelligem Code (für das Tablet, wenn die
 *   Mail an einem anderen Gerät gelesen wird; höchstens 5 Versuche je Anfrage).
 * - Sitzung 14 Tage, serverseitig in Redis (widerrufbar, „überall abmelden“).
 * In Redis stehen nur SHA-256-Hashes von Token, Code und Sitzung – nie die Werte selbst.
 * Nie Token, Codes oder Sitzungen loggen.
 */

export const SITZUNG_COOKIE = "fw_charity";
export const ANFRAGE_COOKIE = "fw_charity_anfrage";
export const LINK_GUELTIG_S = 15 * 60;
export const SITZUNG_GUELTIG_S = 14 * 24 * 3600;
export const MAX_CODE_VERSUCHE = 5;

const sha = (wert: string) => createHash("sha256").update(wert, "utf8").digest("hex");

function gleich(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

type AnfrageDaten = { codeHash: string; linkHash: string };

export function charityAnmeldung(pipeline: RedisPipeline, prefix: string) {
  const k = {
    link: (hash: string) => `${prefix}:link:${hash}`,
    anfrage: (id: string) => `${prefix}:anfrage:${id}`,
    versuche: (id: string) => `${prefix}:anfrage:${id}:versuche`,
    sitzung: (hash: string) => `${prefix}:sitzung:${hash}`,
    sitzungen: `${prefix}:sitzungen`,
  };

  async function neueSitzung(): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const hash = sha(token);
    await pipeline([
      ["SET", k.sitzung(hash), "1", "EX", SITZUNG_GUELTIG_S],
      ["SADD", k.sitzungen, hash],
    ]);
    return token;
  }

  return {
    /** Neue Anfrage: liefert Anfrage-ID (Cookie am Tablet), Link-Token und Code (nur für die Mail). */
    async neueAnfrage(): Promise<{ anfrageId: string; token: string; code: string }> {
      const anfrageId = randomBytes(16).toString("hex");
      const token = randomBytes(32).toString("base64url");
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const daten: AnfrageDaten = { codeHash: sha(`${anfrageId}:${code}`), linkHash: sha(token) };
      await pipeline([
        ["SET", k.link(daten.linkHash), anfrageId, "EX", LINK_GUELTIG_S],
        ["SET", k.anfrage(anfrageId), JSON.stringify(daten), "EX", LINK_GUELTIG_S],
      ]);
      return { anfrageId, token, code };
    },

    /** Link aus der Mail einlösen → Sitzungs-Token oder null (abgelaufen, schon benutzt, unbekannt). */
    async loeseLinkEin(token: string): Promise<string | null> {
      if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
      const [anfrageId] = await pipeline([["GETDEL", k.link(sha(token))]]);
      if (typeof anfrageId !== "string") return null;
      await pipeline([["DEL", k.anfrage(anfrageId), k.versuche(anfrageId)]]);
      return neueSitzung();
    },

    /** Code am Tablet einlösen (Anfrage-ID aus dem Cookie) → Sitzungs-Token oder null. */
    async loeseCodeEin(anfrageId: string, code: string): Promise<string | null> {
      if (!/^[a-f0-9]{32}$/.test(anfrageId) || !/^\d{6}$/.test(code)) return null;
      // SET … NX legt den Zähler mit Ablauf an, INCR behält den Ablauf bei
      const [roh, , versuche] = await pipeline([
        ["GET", k.anfrage(anfrageId)],
        ["SET", k.versuche(anfrageId), 0, "EX", LINK_GUELTIG_S, "NX"],
        ["INCR", k.versuche(anfrageId)],
      ]);
      if (typeof roh !== "string") return null;
      const daten = JSON.parse(roh) as AnfrageDaten;
      if (Number(versuche) > MAX_CODE_VERSUCHE) {
        await pipeline([["DEL", k.anfrage(anfrageId), k.link(daten.linkHash)]]);
        return null;
      }
      if (!gleich(daten.codeHash, sha(`${anfrageId}:${code}`))) return null;
      await pipeline([["DEL", k.anfrage(anfrageId), k.link(daten.linkHash), k.versuche(anfrageId)]]);
      return neueSitzung();
    },

    async pruefeSitzung(token: string | undefined): Promise<boolean> {
      if (!token || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) return false;
      const [wert] = await pipeline([["GET", k.sitzung(sha(token))]]);
      return wert === "1";
    },

    async beendeSitzung(token: string | undefined): Promise<void> {
      if (!token) return;
      const hash = sha(token);
      await pipeline([
        ["DEL", k.sitzung(hash)],
        ["SREM", k.sitzungen, hash],
      ]);
    },

    /** Alle Geräte abmelden (z. B. wenn das Tablet weg ist) */
    async beendeAlle(): Promise<void> {
      const [hashes] = await pipeline([["SMEMBERS", k.sitzungen]]);
      const liste = Array.isArray(hashes) ? hashes.map(String) : [];
      await pipeline([["DEL", k.sitzungen, ...liste.map((h) => k.sitzung(h))]]);
    },
  };
}

export type CharityAnmeldung = ReturnType<typeof charityAnmeldung>;
