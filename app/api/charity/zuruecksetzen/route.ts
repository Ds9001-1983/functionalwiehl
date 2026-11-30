import type { NextRequest } from "next/server";
import { antwort, jsonBody, log, schreibzugriff } from "@/lib/charity/server";

/** POST /api/charity/zuruecksetzen/ { bestaetigung: "LÖSCHEN" } – alle Läufe löschen (nach der Probe) */
export async function POST(request: NextRequest) {
  const zugriff = await schreibzugriff(request);
  if ("fehler" in zugriff) return zugriff.fehler;
  const body = await jsonBody(request);
  if (typeof body?.bestaetigung !== "string" || body.bestaetigung.trim().toUpperCase() !== "LÖSCHEN") {
    return antwort(400, { ok: false, fehler: "bestaetigung" });
  }
  try {
    await zugriff.d.store.zuruecksetzen();
  } catch {
    log("zuruecksetzen");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
  return antwort(200, { ok: true });
}
