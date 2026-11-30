import type { NextRequest } from "next/server";
import { parseEuro } from "@/lib/charity/rechnen";
import { antwort, jsonBody, log, schreibzugriff } from "@/lib/charity/server";

/** PUT /api/charity/einstellungen/ { euroProKmRad, euroProKmLaufband } – je 0 bis 100 € */
export async function PUT(request: NextRequest) {
  const zugriff = await schreibzugriff(request);
  if ("fehler" in zugriff) return zugriff.fehler;
  const body = await jsonBody(request);
  const rad = parseEuro(body?.euroProKmRad);
  const laufband = parseEuro(body?.euroProKmLaufband);
  if (rad === null || laufband === null) return antwort(400, { ok: false, fehler: "eingabe" });
  const einstellungen = { euroProKmRad: rad, euroProKmLaufband: laufband };
  try {
    await zugriff.d.store.setzeEinstellungen(einstellungen);
  } catch {
    log("einstellungen");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
  return antwort(200, { ok: true, einstellungen });
}
