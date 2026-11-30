import type { NextRequest } from "next/server";
import { ANFRAGE_COOKIE, SITZUNG_COOKIE, SITZUNG_GUELTIG_S } from "@/lib/charity/anmeldung";
import { antwort, cookieOptionen, dienste, jsonBody, log } from "@/lib/charity/server";
import { gleicherOrigin } from "@/lib/request";

/**
 * POST /api/charity/anmelden/einloesen/
 *   { token }  – Link aus der Mail (Knopf „Jetzt anmelden“)
 *   { code }   – 6-stelliger Code am Tablet, Anfrage aus dem Cookie fw_charity_anfrage
 * Erfolg: Sitzungs-Cookie fw_charity (14 Tage). Fehler: 400 ungültig/abgelaufen.
 */
export async function POST(request: NextRequest) {
  if (!gleicherOrigin(request.headers)) return antwort(403, { ok: false, fehler: "origin" });
  const d = dienste();
  if (!d) return antwort(503, { ok: false, fehler: "speicher" });
  const body = await jsonBody(request);
  if (!body) return antwort(400, { ok: false, fehler: "eingabe" });

  let sitzung: string | null = null;
  try {
    if (typeof body.token === "string") {
      sitzung = await d.anmeldung.loeseLinkEin(body.token);
    } else if (typeof body.code === "string") {
      const anfrageId = request.cookies.get(ANFRAGE_COOKIE)?.value ?? "";
      sitzung = await d.anmeldung.loeseCodeEin(anfrageId, body.code.replace(/\s/g, ""));
    }
  } catch {
    log("einloesen");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
  if (!sitzung) return antwort(400, { ok: false, fehler: "ungueltig" });

  const res = antwort(200, { ok: true });
  res.cookies.set(SITZUNG_COOKIE, sitzung, cookieOptionen(SITZUNG_GUELTIG_S));
  res.cookies.set(ANFRAGE_COOKIE, "", cookieOptionen(0));
  return res;
}
