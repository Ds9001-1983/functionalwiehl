import type { NextRequest } from "next/server";
import { pruefeLauf, type Lauf } from "@/lib/charity/rechnen";
import { antwort, jsonBody, log, schreibzugriff } from "@/lib/charity/server";

/**
 * POST /api/charity/laeufe/ { geraet, slot, name, km, gluecksrad? } – neuen Lauf speichern (Sitzung nötig).
 * gluecksrad: id aus GLUECKSRAD (content/charity.ts); fehlt/null = nicht gedreht.
 * Antwort { ok, lauf } | 400 { fehler: geraet|slot|name|km|gluecksrad } | 401 | 403 |
 * 409 { fehler: belegt } (Gerät hat in der Stunde schon einen Lauf) | 503.
 * Namen sind Personendaten: nie loggen.
 */
export async function POST(request: NextRequest) {
  const zugriff = await schreibzugriff(request);
  if ("fehler" in zugriff) return zugriff.fehler;
  const body = await jsonBody(request);
  if (!body) return antwort(400, { ok: false, fehler: "eingabe" });
  const pruefung = pruefeLauf(body, Date.now());
  if (!pruefung.ok) return antwort(400, { ok: false, fehler: pruefung.fehler });

  const lauf: Lauf = { id: crypto.randomUUID(), ...pruefung.lauf, erstellt: new Date().toISOString() };
  try {
    if ((await zugriff.d.store.speichereLauf(lauf, "neu")) === "belegt") {
      return antwort(409, { ok: false, fehler: "belegt" });
    }
  } catch {
    log("lauf_speichern");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
  return antwort(200, { ok: true, lauf });
}
