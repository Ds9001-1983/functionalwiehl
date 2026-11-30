import type { NextRequest } from "next/server";
import { SITZUNG_COOKIE } from "@/lib/charity/anmeldung";
import { antwort, cookieOptionen, jsonBody, log, schreibzugriff } from "@/lib/charity/server";

/** POST /api/charity/abmelden/ { ueberall?: true } – dieses Gerät oder alle Geräte abmelden */
export async function POST(request: NextRequest) {
  const zugriff = await schreibzugriff(request);
  if ("fehler" in zugriff) return zugriff.fehler;
  const body = await jsonBody(request);
  try {
    if (body?.ueberall === true) await zugriff.d.anmeldung.beendeAlle();
    else await zugriff.d.anmeldung.beendeSitzung(request.cookies.get(SITZUNG_COOKIE)?.value);
  } catch {
    log("abmelden");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
  const res = antwort(200, { ok: true });
  res.cookies.set(SITZUNG_COOKIE, "", cookieOptionen(0));
  return res;
}
