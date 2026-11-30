import type { NextRequest } from "next/server";
import { antwort, dienste, log } from "@/lib/charity/server";

/**
 * Öffentlicher Stand der Charity-Challenge für Wand und Tablet (nur lesend).
 *   GET /api/charity/stand/        → { version, serverZeit, laeufe, einstellungen, letzter }
 *   GET /api/charity/stand/?v=12   → { unveraendert: true, version, serverZeit }, wenn sich nichts
 *                                    geändert hat (kostet genau einen Redis-Befehl; Wand fragt alle 4 s)
 */
export async function GET(request: NextRequest) {
  const d = dienste();
  if (!d) return antwort(503, { ok: false, fehler: "speicher" });
  const v = request.nextUrl.searchParams.get("v");
  try {
    if (v !== null) {
      const version = await d.store.version();
      if (String(version) === v) return antwort(200, { unveraendert: true, version, serverZeit: Date.now() });
    }
    const stand = await d.store.stand();
    return antwort(200, { ...stand, serverZeit: Date.now() });
  } catch {
    log("stand");
    return antwort(503, { ok: false, fehler: "speicher" });
  }
}
