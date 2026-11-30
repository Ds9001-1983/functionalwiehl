import { upstashAusEnv, type RedisBefehl, type RedisPipeline } from "../upstash-rest";
import {
  STANDARD_EINSTELLUNGEN,
  type Aenderung,
  type Einstellungen,
  type Lauf,
} from "./rechnen";

/**
 * Speicher der Charity-Challenge in Upstash Redis (Frankfurt), Schlüssel je Umgebung:
 * charity:production, charity:preview, lokal charity:local.
 *
 *   {p}:laeufe        Hash id → Lauf als JSON
 *   {p}:belegt        Hash „geraet:slot“ → id (ein Lauf je Gerät und Stunde, per HSETNX)
 *   {p}:einstellungen €/km als JSON
 *   {p}:version       Zähler, steigt bei jedem Schreiben (Wand fragt nur ihn ab)
 *   {p}:letzter       letzte Änderung als JSON (Einblendung auf der Wand)
 *   {p}:link:… / :anfrage:… / :sitzung:… → lib/charity/anmeldung.ts
 *
 * CHARITY_STORE=memory (nur außerhalb von Vercel) nimmt einen Redis-Nachbau im Speicher,
 * damit die Abnahme dieselben Befehle prüft wie Production.
 * Relative Importe statt "@/", damit die Unit-Specs das Modul direkt laden können.
 */

type Env = Record<string, string | undefined>;

export function charityPrefix(env: Env = process.env): string {
  return `charity:${env.VERCEL_ENV || "local"}`;
}

/** Pipeline aus der Env; null → Routen antworten 503, nie still „memory“ auf Vercel. */
export function pipelineAusEnv(env: Env = process.env): RedisPipeline | null {
  if (env.CHARITY_STORE === "memory") {
    if (env.VERCEL) {
      console.error("[charity] CHARITY_STORE=memory ist auf Vercel gesperrt");
      return null;
    }
    return memoryPipeline();
  }
  return upstashAusEnv(env);
}

// ---------------------------------------------------------------------------
// Redis-Nachbau für Tests und lokal. Liegt auf globalThis, weil Route-Bundles eigene
// Modulkopien haben können (wie die Mail-Testsenke in lib/mailer.ts).

type Wert = { art: "s"; v: string } | { art: "h"; v: Map<string, string> } | { art: "set"; v: Set<string> };
type MemoryDb = { daten: Map<string, Wert>; ablauf: Map<string, number> };

function memoryDb(): MemoryDb {
  const g = globalThis as typeof globalThis & { __fwCharityDb?: MemoryDb };
  g.__fwCharityDb ??= { daten: new Map(), ablauf: new Map() };
  return g.__fwCharityDb;
}

export function memoryPipeline(db: MemoryDb = memoryDb()): RedisPipeline {
  const lebt = (key: string) => {
    const bis = db.ablauf.get(key);
    if (bis !== undefined && bis <= Date.now()) {
      db.daten.delete(key);
      db.ablauf.delete(key);
    }
    return db.daten.get(key);
  };
  const hash = (key: string) => {
    const w = lebt(key);
    if (w?.art === "h") return w.v;
    const neu = new Map<string, string>();
    db.daten.set(key, { art: "h", v: neu });
    return neu;
  };
  const menge = (key: string) => {
    const w = lebt(key);
    if (w?.art === "set") return w.v;
    const neu = new Set<string>();
    db.daten.set(key, { art: "set", v: neu });
    return neu;
  };

  function fuehreAus([name, ...args]: RedisBefehl): unknown {
    const a = args.map(String);
    const key = a[0];
    switch (String(name).toUpperCase()) {
      case "GET": {
        const w = lebt(key);
        return w?.art === "s" ? w.v : null;
      }
      case "GETDEL": {
        const w = lebt(key);
        db.daten.delete(key);
        db.ablauf.delete(key);
        return w?.art === "s" ? w.v : null;
      }
      case "SET": {
        const optionen = a.slice(2).map((o) => o.toUpperCase());
        if (optionen.includes("NX") && lebt(key)) return null;
        db.daten.set(key, { art: "s", v: a[1] });
        db.ablauf.delete(key);
        const ex = optionen.indexOf("EX");
        if (ex >= 0) db.ablauf.set(key, Date.now() + Number(a[2 + ex + 1]) * 1000);
        return "OK";
      }
      case "INCR": {
        const w = lebt(key);
        const neu = (w?.art === "s" ? Number(w.v) : 0) + 1;
        db.daten.set(key, { art: "s", v: String(neu) });
        return neu;
      }
      case "DEL": {
        let anzahl = 0;
        for (const k of a) {
          if (lebt(k)) anzahl++;
          db.daten.delete(k);
          db.ablauf.delete(k);
        }
        return anzahl;
      }
      case "HSET": {
        const h = hash(key);
        let neu = 0;
        for (let i = 1; i < a.length; i += 2) {
          if (!h.has(a[i])) neu++;
          h.set(a[i], a[i + 1]);
        }
        return neu;
      }
      case "HSETNX": {
        const h = hash(key);
        if (h.has(a[1])) return 0;
        h.set(a[1], a[2]);
        return 1;
      }
      case "HGET": {
        const w = lebt(key);
        return w?.art === "h" ? (w.v.get(a[1]) ?? null) : null;
      }
      case "HDEL": {
        const w = lebt(key);
        if (w?.art !== "h") return 0;
        return a.slice(1).filter((f) => w.v.delete(f)).length;
      }
      case "HGETALL": {
        const w = lebt(key);
        // wie Upstash REST: flache Liste [feld, wert, feld, wert, …]
        return w?.art === "h" ? [...w.v].flat() : [];
      }
      case "SADD": {
        const s = menge(key);
        return a.slice(1).filter((m) => !s.has(m) && s.add(m)).length;
      }
      case "SREM": {
        const w = lebt(key);
        if (w?.art !== "set") return 0;
        return a.slice(1).filter((m) => w.v.delete(m)).length;
      }
      case "SMEMBERS": {
        const w = lebt(key);
        return w?.art === "set" ? [...w.v] : [];
      }
      default:
        throw new Error(`memoryPipeline: Befehl ${String(name)} fehlt`);
    }
  }

  return async (befehle) => befehle.map(fuehreAus);
}

// ---------------------------------------------------------------------------

export type CharityStand = {
  version: number;
  laeufe: Lauf[];
  einstellungen: Einstellungen;
  letzter: Aenderung | null;
};

function jsonOder<T>(wert: unknown, ersatz: T): T {
  if (typeof wert !== "string") return ersatz;
  try {
    return JSON.parse(wert) as T;
  } catch {
    return ersatz;
  }
}

/** Upstash liefert HGETALL als flache Liste, ältere Clients als Objekt – beides lesen. */
function hashWerte(wert: unknown): string[] {
  if (Array.isArray(wert)) return wert.filter((_, i) => i % 2 === 1).map(String);
  if (wert && typeof wert === "object") return Object.values(wert).map(String);
  return [];
}

/** Feld der Belegung: ein Lauf je Gerät und Stunde („rad1:5“) */
const belegtFeld = (lauf: Pick<Lauf, "geraet" | "slot">) => `${lauf.geraet}:${lauf.slot}`;

const parseLaeufe = (roh: unknown): Lauf[] =>
  hashWerte(roh)
    .map((j) => jsonOder<Lauf | null>(j, null))
    .filter((l): l is Lauf => l !== null);

export function charityStore(pipeline: RedisPipeline, prefix: string) {
  const k = {
    laeufe: `${prefix}:laeufe`,
    /** Hash „geraet:slot“ → id des Laufs (Dennis, 30.11.: nie zwei Einträge je Gerät und Stunde) */
    belegt: `${prefix}:belegt`,
    einstellungen: `${prefix}:einstellungen`,
    version: `${prefix}:version`,
    letzter: `${prefix}:letzter`,
  };
  const aenderung = (art: Aenderung["art"], lauf?: Lauf): string =>
    JSON.stringify({ art, lauf, zeit: new Date().toISOString() } satisfies Aenderung);

  /**
   * Reserviert Gerät + Stunde für den Lauf: HSETNX ist atomar (Doppeltipp, zweites Gerät).
   * Zusätzlich Abgleich mit den gespeicherten Läufen, falls ein Lauf ohne Reservierung
   * existiert (Probe vom 30.11. vor dieser Regel). false = schon belegt.
   */
  async function reserviere(lauf: Lauf): Promise<boolean> {
    const feld = belegtFeld(lauf);
    const [gesetzt, besitzer, alle] = await pipeline([
      ["HSETNX", k.belegt, feld, lauf.id],
      ["HGET", k.belegt, feld],
      ["HGETALL", k.laeufe],
    ]);
    if (Number(gesetzt) !== 1 && besitzer !== lauf.id) return false;
    if (parseLaeufe(alle).some((l) => l.id !== lauf.id && belegtFeld(l) === feld)) {
      if (Number(gesetzt) === 1) await pipeline([["HDEL", k.belegt, feld]]);
      return false;
    }
    return true;
  }

  /** Gibt Gerät + Stunde eines Laufs frei, aber nur, wenn sie ihm gehört */
  async function freigabeBefehle(lauf: Lauf): Promise<RedisBefehl[]> {
    const [besitzer] = await pipeline([["HGET", k.belegt, belegtFeld(lauf)]]);
    return besitzer === lauf.id ? [["HDEL", k.belegt, belegtFeld(lauf)]] : [];
  }

  return {
    async version(): Promise<number> {
      const [v] = await pipeline([["GET", k.version]]);
      return Number(v ?? 0);
    },

    async stand(): Promise<CharityStand> {
      const [v, laeufe, einstellungen, letzter] = await pipeline([
        ["GET", k.version],
        ["HGETALL", k.laeufe],
        ["GET", k.einstellungen],
        ["GET", k.letzter],
      ]);
      return {
        version: Number(v ?? 0),
        laeufe: parseLaeufe(laeufe),
        einstellungen: { ...STANDARD_EINSTELLUNGEN, ...jsonOder<Partial<Einstellungen>>(einstellungen, {}) },
        letzter: jsonOder<Aenderung | null>(letzter, null),
      };
    },

    async lauf(id: string): Promise<Lauf | null> {
      const [j] = await pipeline([["HGET", k.laeufe, id]]);
      return jsonOder<Lauf | null>(j, null);
    },

    /**
     * Neu anlegen, ändern oder wiederherstellen. "belegt", wenn das Gerät in dieser Stunde
     * schon einen anderen Lauf hat – dann wird nichts geschrieben.
     */
    async speichereLauf(lauf: Lauf, art: "neu" | "geaendert"): Promise<"ok" | "belegt"> {
      const alt = await this.lauf(lauf.id);
      if (!(await reserviere(lauf))) return "belegt";
      const freigabe = alt && belegtFeld(alt) !== belegtFeld(lauf) ? await freigabeBefehle(alt) : [];
      await pipeline([
        ["HSET", k.laeufe, lauf.id, JSON.stringify(lauf)],
        ...freigabe,
        ["INCR", k.version],
        ["SET", k.letzter, aenderung(art, lauf)],
      ]);
      return "ok";
    },

    async loescheLauf(id: string): Promise<Lauf | null> {
      const lauf = await this.lauf(id);
      if (!lauf) return null;
      await pipeline([
        ["HDEL", k.laeufe, id],
        ...(await freigabeBefehle(lauf)),
        ["INCR", k.version],
        ["SET", k.letzter, aenderung("geloescht", lauf)],
      ]);
      return lauf;
    },

    async setzeEinstellungen(einstellungen: Einstellungen): Promise<void> {
      await pipeline([
        ["SET", k.einstellungen, JSON.stringify(einstellungen)],
        ["INCR", k.version],
        ["SET", k.letzter, aenderung("geaendert")],
      ]);
    },

    /** Alle Läufe löschen (nach der Probe), €/km bleiben */
    async zuruecksetzen(): Promise<void> {
      await pipeline([
        ["DEL", k.laeufe, k.belegt],
        ["INCR", k.version],
        ["SET", k.letzter, aenderung("zurueckgesetzt")],
      ]);
    },
  };
}

export type CharityStore = ReturnType<typeof charityStore>;
